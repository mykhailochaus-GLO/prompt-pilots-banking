"""UC1 tests — account creation, listing, and balance lookup.

Accounts are opened and listed by Bank Operations, so these run through the
authenticated `ops_client` fixture from conftest.py.
"""

import pytest

from app.database import SessionLocal
from app.models import Transaction, TransactionType


def test_create_account_with_initial_deposit(ops_client):
    resp = ops_client.post(
        "/api/accounts",
        json={"owner_name": "Dana Test", "password": "dana1234", "initial_deposit": 10_000},
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["owner_name"] == "Dana Test"
    assert body["balance"] == 10_000
    assert body["allowed_limit"] == 0
    assert body["id"] > 0

    # The opening deposit is recorded as a transaction.
    db = SessionLocal()
    try:
        txs = (
            db.query(Transaction)
            .filter(Transaction.account_id == body["id"])
            .all()
        )
        assert len(txs) == 1
        assert txs[0].type == TransactionType.deposit
        assert txs[0].amount == 10_000
    finally:
        db.close()


def test_create_account_without_deposit_has_no_transaction(ops_client):
    resp = ops_client.post("/api/accounts", json={"owner_name": "Zero Balance", "password": "zero1234"})
    assert resp.status_code == 201
    body = resp.json()
    assert body["balance"] == 0

    db = SessionLocal()
    try:
        count = (
            db.query(Transaction)
            .filter(Transaction.account_id == body["id"])
            .count()
        )
        assert count == 0
    finally:
        db.close()


def test_create_account_with_overdraft_limit(ops_client):
    resp = ops_client.post(
        "/api/accounts",
        json={"owner_name": "Overdraft User", "password": "over1234", "allowed_limit": -50_000},
    )
    assert resp.status_code == 201
    assert resp.json()["allowed_limit"] == -50_000


def test_list_accounts_includes_created(ops_client):
    created = ops_client.post(
        "/api/accounts", json={"owner_name": "Listed User", "password": "list1234", "initial_deposit": 500}
    ).json()
    listed = ops_client.get("/api/accounts").json()
    ids = [a["id"] for a in listed]
    assert created["id"] in ids
    # Ordered by id ascending.
    assert ids == sorted(ids)


def test_get_account_returns_balance(ops_client):
    created = ops_client.post(
        "/api/accounts", json={"owner_name": "Balance User", "password": "bala1234", "initial_deposit": 123_45}
    ).json()
    resp = ops_client.get(f"/api/accounts/{created['id']}")
    assert resp.status_code == 200
    assert resp.json()["balance"] == 123_45


def test_get_unknown_account_returns_404(ops_client):
    resp = ops_client.get("/api/accounts/999999")
    assert resp.status_code == 404
    assert resp.json()["detail"] == "Account not found"


@pytest.mark.parametrize(
    "payload",
    [
        {"owner_name": "", "password": "pass1234"},  # empty name
        {"owner_name": "X"},  # missing password
        {"owner_name": "X", "password": "abc"},  # password too short
        {"owner_name": "X", "password": "pass1234", "initial_deposit": -100},  # negative deposit
        {"owner_name": "X", "password": "pass1234", "allowed_limit": 100},  # positive limit not allowed
    ],
)
def test_validation_errors(ops_client, payload):
    assert ops_client.post("/api/accounts", json=payload).status_code == 422
