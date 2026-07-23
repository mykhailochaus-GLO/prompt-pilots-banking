"""UC3 tests — full transaction history.

Rows are inserted straight through the DB session so these tests do not depend
on UC2 (deposit/withdraw/transfer) being implemented yet. Requests go through
the authenticated `ops_client` fixture from conftest.py.
"""

from datetime import datetime, timedelta, timezone

import pytest

from app.database import SessionLocal
from app.models import Account, Transaction, TransactionType

BASE_TIME = datetime(2026, 1, 1, 12, 0, 0, tzinfo=timezone.utc)


def _new_account(owner_name: str) -> int:
    db = SessionLocal()
    try:
        account = Account(owner_name=owner_name, balance=0)
        db.add(account)
        db.commit()
        return account.id
    finally:
        db.close()


def _add_transactions(account_id: int, specs: list[tuple[TransactionType, int, int]]) -> list[int]:
    """Insert (type, amount, minutes_offset) rows; returns the new ids."""
    db = SessionLocal()
    try:
        rows = [
            Transaction(
                account_id=account_id,
                type=tx_type,
                amount=amount,
                created_at=BASE_TIME + timedelta(minutes=minutes),
            )
            for tx_type, amount, minutes in specs
        ]
        db.add_all(rows)
        db.commit()
        return [row.id for row in rows]
    finally:
        db.close()


def test_unknown_account_returns_404(ops_client):
    resp = ops_client.get("/api/accounts/999999/transactions")
    assert resp.status_code == 404
    assert resp.json()["detail"] == "Account not found"


def test_empty_history(ops_client):
    account_id = _new_account("History Empty")
    resp = ops_client.get(f"/api/accounts/{account_id}/transactions")
    assert resp.status_code == 200
    assert resp.json() == {"items": [], "total": 0}


def test_newest_first_ordering(ops_client):
    account_id = _new_account("History Ordered")
    _add_transactions(
        account_id,
        [
            (TransactionType.deposit, 1_000, 0),
            (TransactionType.withdrawal, 200, 10),
            (TransactionType.deposit, 5_000, 20),
        ],
    )
    body = ops_client.get(f"/api/accounts/{account_id}/transactions").json()
    assert body["total"] == 3
    assert [t["amount"] for t in body["items"]] == [5_000, 200, 1_000]
    timestamps = [t["created_at"] for t in body["items"]]
    assert timestamps == sorted(timestamps, reverse=True)


def test_ordering_is_stable_for_equal_timestamps(ops_client):
    account_id = _new_account("History Same Instant")
    ids = _add_transactions(
        account_id,
        [
            (TransactionType.deposit, 100, 0),
            (TransactionType.deposit, 200, 0),
            (TransactionType.deposit, 300, 0),
        ],
    )
    body = ops_client.get(f"/api/accounts/{account_id}/transactions").json()
    # Same created_at → highest id first (the tiebreaker).
    assert [t["id"] for t in body["items"]] == sorted(ids, reverse=True)


def test_pagination(ops_client):
    account_id = _new_account("History Paged")
    _add_transactions(
        account_id,
        [(TransactionType.deposit, (i + 1) * 100, i) for i in range(5)],
    )
    full = ops_client.get(f"/api/accounts/{account_id}/transactions").json()
    assert full["total"] == 5
    # Newest first: 500, 400, 300, 200, 100.
    assert [t["amount"] for t in full["items"]] == [500, 400, 300, 200, 100]

    page = ops_client.get(
        f"/api/accounts/{account_id}/transactions", params={"limit": 2, "offset": 2}
    ).json()
    assert page["total"] == 5
    assert [t["amount"] for t in page["items"]] == [300, 200]
    assert [t["id"] for t in page["items"]] == [t["id"] for t in full["items"][2:4]]


def test_other_accounts_transactions_are_excluded(ops_client):
    mine = _new_account("History Mine")
    theirs = _new_account("History Theirs")
    _add_transactions(mine, [(TransactionType.deposit, 1_000, 0)])
    _add_transactions(theirs, [(TransactionType.deposit, 9_999, 0)] * 3)

    body = ops_client.get(f"/api/accounts/{mine}/transactions").json()
    assert body["total"] == 1
    assert [t["account_id"] for t in body["items"]] == [mine]
    assert body["items"][0]["amount"] == 1_000


def test_transfer_counterparty_id_and_name_are_returned(ops_client):
    account_id = _new_account("History Counterparty")
    other_id = _new_account("History Counterparty Other")
    db = SessionLocal()
    try:
        db.add(
            Transaction(
                account_id=account_id,
                type=TransactionType.transfer_out,
                amount=2_500,
                counterparty_account_id=other_id,
                created_at=BASE_TIME,
            )
        )
        db.commit()
    finally:
        db.close()

    item = ops_client.get(f"/api/accounts/{account_id}/transactions").json()["items"][0]
    assert item["type"] == "transfer_out"
    assert item["counterparty_account_id"] == other_id
    assert item["counterparty_name"] == "History Counterparty Other"


def test_deposits_and_withdrawals_have_no_counterparty_name(ops_client):
    account_id = _new_account("History No Counterparty")
    _add_transactions(
        account_id,
        [(TransactionType.deposit, 1_000, 0), (TransactionType.withdrawal, 400, 1)],
    )
    items = ops_client.get(f"/api/accounts/{account_id}/transactions").json()["items"]
    for item in items:
        assert item["counterparty_account_id"] is None
        assert item["counterparty_name"] is None


def test_counterparty_names_resolved_across_a_page(ops_client):
    """One page may reference several counterparties — each gets its own name."""
    account_id = _new_account("History Many Counterparties")
    others = [_new_account(f"History Peer {i}") for i in range(3)]
    db = SessionLocal()
    try:
        db.add_all(
            Transaction(
                account_id=account_id,
                type=TransactionType.transfer_in,
                amount=100 * (i + 1),
                counterparty_account_id=other,
                created_at=BASE_TIME + timedelta(minutes=i),
            )
            for i, other in enumerate(others)
        )
        db.commit()
    finally:
        db.close()

    items = ops_client.get(f"/api/accounts/{account_id}/transactions").json()["items"]
    resolved = {item["counterparty_account_id"]: item["counterparty_name"] for item in items}
    assert resolved == {other: f"History Peer {i}" for i, other in enumerate(others)}


def test_customer_sees_counterparty_name_without_account_access(ops_client, make_customer):
    """A customer cannot GET another account, but still sees who they paid."""
    account, headers, _ = make_customer("History Payer", "payr1234")
    payee_id = _new_account("History Payee")
    db = SessionLocal()
    try:
        db.add(
            Transaction(
                account_id=account["id"],
                type=TransactionType.transfer_out,
                amount=5_000,
                counterparty_account_id=payee_id,
                created_at=BASE_TIME,
            )
        )
        db.commit()
    finally:
        db.close()

    assert ops_client.get(f"/api/accounts/{payee_id}", headers=headers).status_code == 403
    items = ops_client.get(
        f"/api/accounts/{account['id']}/transactions", headers=headers
    ).json()["items"]
    assert items[0]["counterparty_name"] == "History Payee"


def test_customer_sees_own_history_but_not_someone_elses(ops_client, make_customer):
    account, headers, _ = make_customer("History Customer", "hist1234", initial_deposit=7_500)
    other = _new_account("History Stranger")

    own = ops_client.get(f"/api/accounts/{account['id']}/transactions", headers=headers)
    assert own.status_code == 200
    body = own.json()
    assert body["total"] == 1
    assert body["items"][0]["amount"] == 7_500

    forbidden = ops_client.get(f"/api/accounts/{other}/transactions", headers=headers)
    assert forbidden.status_code == 403


def test_history_requires_a_token(client):
    account_id = _new_account("History No Token")
    assert client.get(f"/api/accounts/{account_id}/transactions").status_code == 401


@pytest.mark.parametrize("params", [{"limit": 0}, {"limit": 201}, {"offset": -1}])
def test_pagination_validation(ops_client, params):
    account_id = _new_account(f"History Bad Params {sorted(params.items())}")
    resp = ops_client.get(f"/api/accounts/{account_id}/transactions", params=params)
    assert resp.status_code == 422
