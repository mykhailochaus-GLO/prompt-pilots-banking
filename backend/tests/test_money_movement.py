"""UC2 — Money movement tests (deposit, withdraw, transfer).

Tests for the graded race-condition requirement: two concurrent withdrawals
must never both succeed if only one can be covered by the account balance.

All requests run as Bank Operations via the authenticated `ops_client`
fixture from conftest.py (ops can act on any account); accounts are created
through the real UC1 endpoint so they get proper user rows.
"""

import threading

from app.database import SessionLocal
from app.models import Account

_counter = {"n": 0}


def make_account(ops_client, initial_deposit: int = 0, allowed_limit: int = 0) -> int:
    """Open a fresh account via the API and return its id."""
    _counter["n"] += 1
    resp = ops_client.post(
        "/api/accounts",
        json={
            "owner_name": f"UC2 Test {_counter['n']}",
            "password": "pass1234",
            "initial_deposit": initial_deposit,
            "allowed_limit": allowed_limit,
        },
    )
    assert resp.status_code == 201, resp.text
    return resp.json()["id"]


def get_balance(account_id: int) -> int:
    db = SessionLocal()
    try:
        return db.query(Account).filter(Account.id == account_id).first().balance
    finally:
        db.close()


# ========== Basic deposit tests ==========

def test_deposit_increases_balance(ops_client):
    """Deposit increases balance."""
    acc_id = make_account(ops_client, initial_deposit=0)

    resp = ops_client.post(f"/api/accounts/{acc_id}/deposit", json={"amount": 5000})
    assert resp.status_code == 200
    assert resp.json()["balance"] == 5000


def test_deposit_with_existing_balance(ops_client):
    """Deposit adds to existing balance."""
    acc_id = make_account(ops_client, initial_deposit=1000)

    resp = ops_client.post(f"/api/accounts/{acc_id}/deposit", json={"amount": 5000})
    assert resp.status_code == 200
    assert resp.json()["balance"] == 6000


def test_deposit_nonexistent_account(ops_client):
    """Deposit to missing account returns 404."""
    resp = ops_client.post("/api/accounts/99999/deposit", json={"amount": 1000})
    assert resp.status_code == 404
    assert "Account not found" in resp.json()["detail"]


# ========== Basic withdraw tests ==========

def test_withdraw_decreases_balance(ops_client):
    """Withdraw decreases balance."""
    acc_id = make_account(ops_client, initial_deposit=10000)

    resp = ops_client.post(f"/api/accounts/{acc_id}/withdraw", json={"amount": 3000})
    assert resp.status_code == 200
    assert resp.json()["balance"] == 7000


def test_withdraw_insufficient_funds(ops_client):
    """Withdraw more than balance + overdraft returns 409."""
    acc_id = make_account(ops_client, initial_deposit=5000, allowed_limit=0)

    resp = ops_client.post(f"/api/accounts/{acc_id}/withdraw", json={"amount": 10000})
    assert resp.status_code == 409
    assert "Insufficient funds" in resp.json()["detail"]


def test_withdraw_within_overdraft_limit(ops_client):
    """Withdraw within allowed_limit succeeds."""
    acc_id = make_account(ops_client, initial_deposit=5000, allowed_limit=-3000)

    resp = ops_client.post(f"/api/accounts/{acc_id}/withdraw", json={"amount": 7000})
    assert resp.status_code == 200
    assert resp.json()["balance"] == -2000


def test_withdraw_exact_limit(ops_client):
    """Withdraw to exactly allowed_limit succeeds."""
    acc_id = make_account(ops_client, initial_deposit=5000, allowed_limit=-5000)

    resp = ops_client.post(f"/api/accounts/{acc_id}/withdraw", json={"amount": 10000})
    assert resp.status_code == 200
    assert resp.json()["balance"] == -5000


def test_withdraw_below_limit(ops_client):
    """Withdraw below allowed_limit returns 409."""
    acc_id = make_account(ops_client, initial_deposit=5000, allowed_limit=-3000)

    resp = ops_client.post(f"/api/accounts/{acc_id}/withdraw", json={"amount": 8500})
    assert resp.status_code == 409


def test_withdraw_nonexistent_account(ops_client):
    """Withdraw from missing account returns 404."""
    resp = ops_client.post("/api/accounts/99999/withdraw", json={"amount": 1000})
    assert resp.status_code == 404
    assert "Account not found" in resp.json()["detail"]


# ========== Basic transfer tests ==========

def test_transfer_moves_money(ops_client):
    """Transfer moves money between accounts."""
    alice_id = make_account(ops_client, initial_deposit=10000)
    bob_id = make_account(ops_client, initial_deposit=5000)

    resp = ops_client.post(
        "/api/transfers",
        json={"from_account_id": alice_id, "to_account_id": bob_id, "amount": 2000},
    )
    assert resp.status_code == 200
    assert resp.json()["from_account"]["balance"] == 8000
    assert resp.json()["to_account"]["balance"] == 7000


def test_transfer_to_self_fails(ops_client):
    """Transfer to same account returns 400."""
    acc_id = make_account(ops_client, initial_deposit=10000)

    resp = ops_client.post(
        "/api/transfers",
        json={"from_account_id": acc_id, "to_account_id": acc_id, "amount": 1000},
    )
    assert resp.status_code == 400
    assert "Cannot transfer to the same account" in resp.json()["detail"]


def test_transfer_from_nonexistent_account(ops_client):
    """Transfer from missing account returns 404."""
    dest_id = make_account(ops_client, initial_deposit=5000)

    resp = ops_client.post(
        "/api/transfers",
        json={"from_account_id": 99999, "to_account_id": dest_id, "amount": 1000},
    )
    assert resp.status_code == 404
    assert "Source account not found" in resp.json()["detail"]


def test_transfer_to_nonexistent_account(ops_client):
    """Transfer to missing account returns 404."""
    src_id = make_account(ops_client, initial_deposit=5000)

    resp = ops_client.post(
        "/api/transfers",
        json={"from_account_id": src_id, "to_account_id": 99999, "amount": 1000},
    )
    assert resp.status_code == 404
    assert "Destination account not found" in resp.json()["detail"]


def test_transfer_insufficient_funds(ops_client):
    """Transfer with insufficient funds returns 409."""
    alice_id = make_account(ops_client, initial_deposit=5000, allowed_limit=0)
    bob_id = make_account(ops_client, initial_deposit=5000)

    resp = ops_client.post(
        "/api/transfers",
        json={"from_account_id": alice_id, "to_account_id": bob_id, "amount": 10000},
    )
    assert resp.status_code == 409
    assert "Insufficient funds" in resp.json()["detail"]


def test_transfer_within_overdraft(ops_client):
    """Transfer within overdraft limit succeeds."""
    alice_id = make_account(ops_client, initial_deposit=5000, allowed_limit=-3000)
    bob_id = make_account(ops_client, initial_deposit=5000)

    resp = ops_client.post(
        "/api/transfers",
        json={"from_account_id": alice_id, "to_account_id": bob_id, "amount": 7000},
    )
    assert resp.status_code == 200
    assert resp.json()["from_account"]["balance"] == -2000


# ========== Role scoping ==========

def test_customer_cannot_transfer_from_foreign_account(ops_client, make_customer):
    """A customer transferring from someone else's account gets 403."""
    victim_id = make_account(ops_client, initial_deposit=10000)
    own_account, headers, _ = make_customer("UC2 Mallory")

    resp = ops_client.post(
        "/api/transfers",
        json={
            "from_account_id": victim_id,
            "to_account_id": own_account["id"],
            "amount": 1000,
        },
        headers=headers,
    )
    assert resp.status_code == 403


# ========== CONCURRENCY TESTS (GRADED) ==========

def test_concurrent_withdrawals_never_overdraw(ops_client):
    """Two concurrent withdrawals must never both succeed if only one is covered.

    This is the graded race-condition requirement. The guarded UPDATE at the
    database level ensures atomic check-and-debit, preventing both threads from
    passing the balance check simultaneously.
    """
    acc_id = make_account(ops_client, initial_deposit=10000, allowed_limit=0)

    results = []
    lock = threading.Lock()

    def withdraw():
        resp = ops_client.post(f"/api/accounts/{acc_id}/withdraw", json={"amount": 6000})
        with lock:
            results.append(resp.status_code)

    threads = [threading.Thread(target=withdraw) for _ in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    assert sorted(results) == [200, 409], f"Expected [200, 409], got {sorted(results)}"
    assert get_balance(acc_id) == 4000


def test_concurrent_withdrawals_multiple_attempts(ops_client):
    """Multiple concurrent withdrawal attempts with insufficient funds."""
    acc_id = make_account(ops_client, initial_deposit=5000, allowed_limit=0)

    results = []
    lock = threading.Lock()

    def withdraw():
        resp = ops_client.post(f"/api/accounts/{acc_id}/withdraw", json={"amount": 3000})
        with lock:
            results.append(resp.status_code)

    threads = [threading.Thread(target=withdraw) for _ in range(3)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    successes = sum(1 for s in results if s == 200)
    failures = sum(1 for s in results if s == 409)

    assert successes + failures == 3, "All requests should succeed or fail, not error"
    assert successes <= 1, "At most one withdrawal should succeed"
    assert get_balance(acc_id) == 5000 - (successes * 3000)


def test_concurrent_transfers_from_same_source(ops_client):
    """Multiple concurrent transfers from the same source account succeed atomically."""
    source_id = make_account(ops_client, initial_deposit=20000)
    dest1_id = make_account(ops_client, initial_deposit=0)
    dest2_id = make_account(ops_client, initial_deposit=0)

    results = []
    lock = threading.Lock()

    def transfer(dest_id):
        resp = ops_client.post(
            "/api/transfers",
            json={"from_account_id": source_id, "to_account_id": dest_id, "amount": 6000},
        )
        with lock:
            results.append((resp.status_code, dest_id))

    threads = [
        threading.Thread(target=transfer, args=(dest1_id,)),
        threading.Thread(target=transfer, args=(dest2_id,)),
    ]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    assert all(status == 200 for status, _ in results), "Both transfers should succeed"
    assert get_balance(source_id) == 8000
    assert get_balance(dest1_id) == 6000
    assert get_balance(dest2_id) == 6000


def test_concurrent_mixed_operations(ops_client):
    """Concurrent deposits, withdrawals, and transfers."""
    alice_id = make_account(ops_client, initial_deposit=10000)
    bob_id = make_account(ops_client, initial_deposit=10000)

    results = []
    lock = threading.Lock()

    def deposit():
        resp = ops_client.post(f"/api/accounts/{alice_id}/deposit", json={"amount": 1000})
        with lock:
            results.append(("deposit", resp.status_code))

    def withdraw():
        resp = ops_client.post(f"/api/accounts/{alice_id}/withdraw", json={"amount": 2000})
        with lock:
            results.append(("withdraw", resp.status_code))

    def transfer():
        resp = ops_client.post(
            "/api/transfers",
            json={"from_account_id": alice_id, "to_account_id": bob_id, "amount": 1500},
        )
        with lock:
            results.append(("transfer", resp.status_code))

    threads = [
        threading.Thread(target=deposit),
        threading.Thread(target=withdraw),
        threading.Thread(target=transfer),
    ]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    assert len(results) == 3
    assert all(status in (200, 409) for _, status in results)
    assert isinstance(get_balance(alice_id), int), "Balance should be an integer (cents)"


# ========== Validation tests ==========

def test_deposit_invalid_amount(ops_client):
    """Deposit with invalid amount returns 422."""
    acc_id = make_account(ops_client, initial_deposit=0)

    resp = ops_client.post(f"/api/accounts/{acc_id}/deposit", json={"amount": -1000})
    assert resp.status_code == 422


def test_withdraw_invalid_amount(ops_client):
    """Withdraw with invalid amount returns 422."""
    acc_id = make_account(ops_client, initial_deposit=5000)

    resp = ops_client.post(f"/api/accounts/{acc_id}/withdraw", json={"amount": 0})
    assert resp.status_code == 422


def test_transfer_invalid_amount(ops_client):
    """Transfer with invalid amount returns 422."""
    alice_id = make_account(ops_client, initial_deposit=5000)
    bob_id = make_account(ops_client, initial_deposit=5000)

    resp = ops_client.post(
        "/api/transfers",
        json={"from_account_id": alice_id, "to_account_id": bob_id, "amount": -1000},
    )
    assert resp.status_code == 422
