"""UC2 — Money movement tests (deposit, withdraw, transfer).

Tests for the graded race-condition requirement: two concurrent withdrawals
must never both succeed if only one can be covered by the account balance.
"""

import threading
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.database import SessionLocal
from app.models import Account


@pytest.fixture(scope="function")
def client():
    """Isolated TestClient for each test."""
    with TestClient(app) as c:
        yield c


def create_account_direct(owner_name: str, initial_deposit: int = 0, allowed_limit: int = 0):
    """Helper to create an account directly via DB (for testing before UC1 is done)."""
    db = SessionLocal()
    try:
        account = Account(
            owner_name=owner_name,
            balance=initial_deposit,
            allowed_limit=allowed_limit,
        )
        db.add(account)
        db.commit()
        db.refresh(account)
        return account.id
    finally:
        db.close()


# ========== Basic deposit tests ==========

def test_deposit_increases_balance(client):
    """Deposit increases balance."""
    acc_id = create_account_direct("Test User", initial_deposit=0)

    resp = client.post(
        f"/api/accounts/{acc_id}/deposit",
        json={"amount": 5000}
    )
    assert resp.status_code == 200
    assert resp.json()["balance"] == 5000


def test_deposit_with_existing_balance(client):
    """Deposit adds to existing balance."""
    acc_id = create_account_direct("Test User", initial_deposit=1000)

    resp = client.post(
        f"/api/accounts/{acc_id}/deposit",
        json={"amount": 5000}
    )
    assert resp.status_code == 200
    assert resp.json()["balance"] == 6000


def test_deposit_nonexistent_account(client):
    """Deposit to missing account returns 404."""
    resp = client.post(
        "/api/accounts/99999/deposit",
        json={"amount": 1000}
    )
    assert resp.status_code == 404
    assert "Account not found" in resp.json()["detail"]


# ========== Basic withdraw tests ==========

def test_withdraw_decreases_balance(client):
    """Withdraw decreases balance."""
    acc_id = create_account_direct("Test User", initial_deposit=10000)

    resp = client.post(
        f"/api/accounts/{acc_id}/withdraw",
        json={"amount": 3000}
    )
    assert resp.status_code == 200
    assert resp.json()["balance"] == 7000


def test_withdraw_insufficient_funds(client):
    """Withdraw more than balance + overdraft returns 409."""
    acc_id = create_account_direct("Test", initial_deposit=5000, allowed_limit=0)

    resp = client.post(
        f"/api/accounts/{acc_id}/withdraw",
        json={"amount": 10000}
    )
    assert resp.status_code == 409
    assert "Insufficient funds" in resp.json()["detail"]


def test_withdraw_within_overdraft_limit(client):
    """Withdraw within allowed_limit succeeds."""
    acc_id = create_account_direct("Test", initial_deposit=5000, allowed_limit=-3000)

    resp = client.post(
        f"/api/accounts/{acc_id}/withdraw",
        json={"amount": 7000}
    )
    assert resp.status_code == 200
    assert resp.json()["balance"] == -2000


def test_withdraw_exact_limit(client):
    """Withdraw to exactly allowed_limit succeeds."""
    acc_id = create_account_direct("Test", initial_deposit=5000, allowed_limit=-5000)

    resp = client.post(
        f"/api/accounts/{acc_id}/withdraw",
        json={"amount": 10000}
    )
    assert resp.status_code == 200
    assert resp.json()["balance"] == -5000


def test_withdraw_below_limit(client):
    """Withdraw below allowed_limit returns 409."""
    acc_id = create_account_direct("Test", initial_deposit=5000, allowed_limit=-3000)

    resp = client.post(
        f"/api/accounts/{acc_id}/withdraw",
        json={"amount": 8500}
    )
    assert resp.status_code == 409


def test_withdraw_nonexistent_account(client):
    """Withdraw from missing account returns 404."""
    resp = client.post(
        "/api/accounts/99999/withdraw",
        json={"amount": 1000}
    )
    assert resp.status_code == 404
    assert "Account not found" in resp.json()["detail"]


# ========== Basic transfer tests ==========

def test_transfer_moves_money(client):
    """Transfer moves money between accounts."""
    alice_id = create_account_direct("Alice", initial_deposit=10000)
    bob_id = create_account_direct("Bob", initial_deposit=5000)

    resp = client.post(
        "/api/transfers",
        json={"from_account_id": alice_id, "to_account_id": bob_id, "amount": 2000}
    )
    assert resp.status_code == 200
    assert resp.json()["from_account"]["balance"] == 8000
    assert resp.json()["to_account"]["balance"] == 7000


def test_transfer_to_self_fails(client):
    """Transfer to same account returns 400."""
    acc_id = create_account_direct("Test", initial_deposit=10000)

    resp = client.post(
        "/api/transfers",
        json={"from_account_id": acc_id, "to_account_id": acc_id, "amount": 1000}
    )
    assert resp.status_code == 400
    assert "Cannot transfer to the same account" in resp.json()["detail"]


def test_transfer_from_nonexistent_account(client):
    """Transfer from missing account returns 404."""
    dest_id = create_account_direct("Test", initial_deposit=5000)

    resp = client.post(
        "/api/transfers",
        json={"from_account_id": 99999, "to_account_id": dest_id, "amount": 1000}
    )
    assert resp.status_code == 404
    assert "Source account not found" in resp.json()["detail"]


def test_transfer_to_nonexistent_account(client):
    """Transfer to missing account returns 404."""
    src_id = create_account_direct("Test", initial_deposit=5000)

    resp = client.post(
        "/api/transfers",
        json={"from_account_id": src_id, "to_account_id": 99999, "amount": 1000}
    )
    assert resp.status_code == 404
    assert "Destination account not found" in resp.json()["detail"]


def test_transfer_insufficient_funds(client):
    """Transfer with insufficient funds returns 409."""
    alice_id = create_account_direct("Alice", initial_deposit=5000, allowed_limit=0)
    bob_id = create_account_direct("Bob", initial_deposit=5000)

    resp = client.post(
        "/api/transfers",
        json={"from_account_id": alice_id, "to_account_id": bob_id, "amount": 10000}
    )
    assert resp.status_code == 409
    assert "Insufficient funds" in resp.json()["detail"]


def test_transfer_within_overdraft(client):
    """Transfer within overdraft limit succeeds."""
    alice_id = create_account_direct("Alice", initial_deposit=5000, allowed_limit=-3000)
    bob_id = create_account_direct("Bob", initial_deposit=5000)

    resp = client.post(
        "/api/transfers",
        json={"from_account_id": alice_id, "to_account_id": bob_id, "amount": 7000}
    )
    assert resp.status_code == 200
    assert resp.json()["from_account"]["balance"] == -2000


# ========== CONCURRENCY TESTS (GRADED) ==========

def test_concurrent_withdrawals_never_overdraw(client):
    """Two concurrent withdrawals must never both succeed if only one is covered.

    This is the graded race-condition requirement. The guarded UPDATE at the
    database level ensures atomic check-and-debit, preventing both threads from
    passing the balance check simultaneously.
    """
    acc_id = create_account_direct("Race Test", initial_deposit=10000, allowed_limit=0)

    results = []
    lock = threading.Lock()

    def withdraw():
        resp = client.post(
            f"/api/accounts/{acc_id}/withdraw",
            json={"amount": 6000}
        )
        with lock:
            results.append(resp.status_code)

    threads = [threading.Thread(target=withdraw) for _ in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    assert sorted(results) == [200, 409], f"Expected [200, 409], got {sorted(results)}"

    db = SessionLocal()
    try:
        account = db.query(Account).filter(Account.id == acc_id).first()
        assert account.balance == 4000, f"Expected 4000, got {account.balance}"
    finally:
        db.close()


def test_concurrent_withdrawals_multiple_attempts(client):
    """Multiple concurrent withdrawal attempts with insufficient funds."""
    acc_id = create_account_direct("Race Test", initial_deposit=5000, allowed_limit=0)

    results = []
    lock = threading.Lock()

    def withdraw():
        resp = client.post(
            f"/api/accounts/{acc_id}/withdraw",
            json={"amount": 3000}
        )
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

    db = SessionLocal()
    try:
        account = db.query(Account).filter(Account.id == acc_id).first()
        expected_balance = 5000 - (successes * 3000)
        assert account.balance == expected_balance, f"Expected {expected_balance}, got {account.balance}"
    finally:
        db.close()


def test_concurrent_transfers_from_same_source(client):
    """Multiple concurrent transfers from the same source account succeed atomically."""
    source_id = create_account_direct("Source", initial_deposit=20000)
    dest1_id = create_account_direct("Dest1", initial_deposit=0)
    dest2_id = create_account_direct("Dest2", initial_deposit=0)

    results = []
    lock = threading.Lock()

    def transfer(dest_id):
        resp = client.post(
            "/api/transfers",
            json={"from_account_id": source_id, "to_account_id": dest_id, "amount": 6000}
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

    db = SessionLocal()
    try:
        source = db.query(Account).filter(Account.id == source_id).first()
        assert source.balance == 8000, f"Expected 8000 (20000 - 6000 - 6000), got {source.balance}"

        for dest_id in [dest1_id, dest2_id]:
            dest = db.query(Account).filter(Account.id == dest_id).first()
            assert dest.balance == 6000, f"Dest {dest_id} expected 6000, got {dest.balance}"
    finally:
        db.close()


def test_concurrent_mixed_operations(client):
    """Concurrent deposits, withdrawals, and transfers."""
    alice_id = create_account_direct("Alice", initial_deposit=10000)
    bob_id = create_account_direct("Bob", initial_deposit=10000)

    results = []
    lock = threading.Lock()

    def deposit():
        resp = client.post(
            f"/api/accounts/{alice_id}/deposit",
            json={"amount": 1000}
        )
        with lock:
            results.append(("deposit", resp.status_code))

    def withdraw():
        resp = client.post(
            f"/api/accounts/{alice_id}/withdraw",
            json={"amount": 2000}
        )
        with lock:
            results.append(("withdraw", resp.status_code))

    def transfer():
        resp = client.post(
            "/api/transfers",
            json={"from_account_id": alice_id, "to_account_id": bob_id, "amount": 1500}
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

    db = SessionLocal()
    try:
        account = db.query(Account).filter(Account.id == alice_id).first()
        assert isinstance(account.balance, int), "Balance should be an integer (cents)"
    finally:
        db.close()




# ========== Validation tests ==========

def test_deposit_invalid_amount(client):
    """Deposit with invalid amount returns 422."""
    acc_id = create_account_direct("Test", initial_deposit=0)

    resp = client.post(
        f"/api/accounts/{acc_id}/deposit",
        json={"amount": -1000}
    )
    assert resp.status_code == 422


def test_withdraw_invalid_amount(client):
    """Withdraw with invalid amount returns 422."""
    acc_id = create_account_direct("Test", initial_deposit=5000)

    resp = client.post(
        f"/api/accounts/{acc_id}/withdraw",
        json={"amount": 0}
    )
    assert resp.status_code == 422


def test_transfer_invalid_amount(client):
    """Transfer with invalid amount returns 422."""
    alice_id = create_account_direct("Alice", initial_deposit=5000)
    bob_id = create_account_direct("Bob", initial_deposit=5000)

    resp = client.post(
        "/api/transfers",
        json={"from_account_id": alice_id, "to_account_id": bob_id, "amount": -1000}
    )
    assert resp.status_code == 422
