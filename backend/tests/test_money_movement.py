"""UC2 — Money movement tests (deposit, withdraw, transfer).

Tests for the graded race-condition requirement: two concurrent withdrawals
must never both succeed if only one can be covered by the account balance.

Tests use authenticated clients from conftest.py fixtures.
"""

import threading
import pytest


@pytest.fixture(scope="function")
def alice(make_customer):
    """Test customer Alice with $500 initial balance."""
    import uuid
    name = f"UC2 Alice {uuid.uuid4().hex[:8]}"
    account, headers, _ = make_customer(name, "alice123", 50_000)
    return account, headers


@pytest.fixture(scope="function")
def bob(make_customer):
    """Test customer Bob with $100 initial balance (no overdraft)."""
    import uuid
    name = f"UC2 Bob {uuid.uuid4().hex[:8]}"
    account, headers, _ = make_customer(name, "bob12345", 10_000)
    return account, headers


def auth_client(headers):
    """Create TestClient with auth headers."""
    from fastapi.testclient import TestClient
    from app.main import app
    return TestClient(app, headers=headers)


# ========== Deposit Tests ==========

def test_deposit_increases_balance(alice):
    """Deposit increases balance."""
    account, headers = alice
    client = auth_client(headers)

    resp = client.post(
        f"/api/accounts/{account['id']}/deposit",
        json={"amount": 5000}
    )
    assert resp.status_code == 200
    assert resp.json()["balance"] == 55000  # 50000 + 5000


def test_deposit_nonexistent_account(alice):
    """Deposit to someone else's account returns 403."""
    _, headers = alice
    client = auth_client(headers)

    # Trying to deposit to an account user doesn't own
    resp = client.post(
        "/api/accounts/99999/deposit",
        json={"amount": 1000}
    )
    # Auth check happens first, returns 403 before checking if account exists
    assert resp.status_code == 403


# ========== Withdraw Tests ==========

def test_withdraw_decreases_balance(alice):
    """Withdraw decreases balance."""
    account, headers = alice
    client = auth_client(headers)

    resp = client.post(
        f"/api/accounts/{account['id']}/withdraw",
        json={"amount": 3000}
    )
    assert resp.status_code == 200
    assert resp.json()["balance"] == 47000  # 50000 - 3000


def test_withdraw_insufficient_funds(bob):
    """Withdraw more than balance returns 409."""
    account, headers = bob
    client = auth_client(headers)

    resp = client.post(
        f"/api/accounts/{account['id']}/withdraw",
        json={"amount": 15000}  # more than $100 available
    )
    assert resp.status_code == 409
    assert "Insufficient funds" in resp.json()["detail"]


def test_withdraw_nonexistent_account(alice):
    """Withdraw from someone else's account returns 403."""
    _, headers = alice
    client = auth_client(headers)

    resp = client.post(
        "/api/accounts/99999/withdraw",
        json={"amount": 1000}
    )
    # Auth check happens first
    assert resp.status_code == 403


def test_withdraw_invalid_amount(alice):
    """Withdraw with invalid amount returns 422."""
    account, headers = alice
    client = auth_client(headers)

    resp = client.post(
        f"/api/accounts/{account['id']}/withdraw",
        json={"amount": -1000}
    )
    assert resp.status_code == 422


# ========== Transfer Tests ==========

def test_transfer_moves_money(alice, bob):
    """Transfer moves money between accounts."""
    alice_account, alice_headers = alice
    bob_account, _ = bob
    client = auth_client(alice_headers)

    resp = client.post(
        "/api/transfers",
        json={
            "from_account_id": alice_account["id"],
            "to_account_id": bob_account["id"],
            "amount": 2000
        }
    )
    assert resp.status_code == 200
    assert resp.json()["from_account"]["balance"] == 48000  # 50000 - 2000
    assert resp.json()["to_account"]["balance"] == 12000   # 10000 + 2000


def test_transfer_to_self_fails(alice):
    """Transfer to same account returns 400."""
    account, headers = alice
    client = auth_client(headers)

    resp = client.post(
        "/api/transfers",
        json={
            "from_account_id": account["id"],
            "to_account_id": account["id"],
            "amount": 1000
        }
    )
    assert resp.status_code == 400
    assert "Cannot transfer to the same account" in resp.json()["detail"]


def test_transfer_from_nonexistent_account(bob):
    """Transfer from account user doesn't own returns 403."""
    bob_account, bob_headers = bob
    client = auth_client(bob_headers)

    resp = client.post(
        "/api/transfers",
        json={
            "from_account_id": 99999,
            "to_account_id": bob_account["id"],
            "amount": 1000
        }
    )
    # Auth check happens at transfer() level (not via path dependency)
    assert resp.status_code == 403
    assert "transfer from your own account" in resp.json()["detail"]


def test_transfer_to_nonexistent_account(alice):
    """Transfer to missing account returns 404."""
    account, headers = alice
    client = auth_client(headers)

    resp = client.post(
        "/api/transfers",
        json={
            "from_account_id": account["id"],
            "to_account_id": 99999,
            "amount": 1000
        }
    )
    assert resp.status_code == 404
    assert "Destination account not found" in resp.json()["detail"]


def test_transfer_insufficient_funds(alice, bob):
    """Transfer with insufficient funds returns 409."""
    alice_account, alice_headers = alice
    bob_account, _ = bob
    client = auth_client(alice_headers)

    resp = client.post(
        "/api/transfers",
        json={
            "from_account_id": alice_account["id"],
            "to_account_id": bob_account["id"],
            "amount": 100000  # more than available
        }
    )
    assert resp.status_code == 409
    assert "Insufficient funds" in resp.json()["detail"]


def test_transfer_invalid_amount(alice, bob):
    """Transfer with invalid amount returns 422."""
    alice_account, alice_headers = alice
    bob_account, _ = bob
    client = auth_client(alice_headers)

    resp = client.post(
        "/api/transfers",
        json={
            "from_account_id": alice_account["id"],
            "to_account_id": bob_account["id"],
            "amount": -1000
        }
    )
    assert resp.status_code == 422


# ========== CONCURRENCY TESTS (GRADED) ==========

def test_concurrent_withdrawals_never_overdraw(alice):
    """Two concurrent withdrawals from same account — only one succeeds.

    This is the graded race-condition requirement. Guarded UPDATE at the
    database level ensures atomicity.
    """
    account, headers = alice
    client = auth_client(headers)

    # Two concurrent withdrawals of $30000 each from $50000
    # Only one should succeed (one will get 409 Insufficient funds)
    results = []
    lock = threading.Lock()

    def withdraw():
        resp = client.post(
            f"/api/accounts/{account['id']}/withdraw",
            json={"amount": 30000}
        )
        with lock:
            results.append(resp.status_code)

    threads = [threading.Thread(target=withdraw) for _ in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    # Exactly one should succeed (200), one should fail (409)
    assert sorted(results) == [200, 409], f"Expected [200, 409], got {sorted(results)}"

    # Verify final balance: 50000 - 30000 = 20000
    final = client.get(f"/api/accounts/{account['id']}")
    assert final.status_code == 200
    assert final.json()["balance"] == 20000


def test_concurrent_withdrawals_multiple_attempts(alice):
    """Three concurrent withdrawal attempts — at most one succeeds."""
    account, headers = alice
    client = auth_client(headers)

    results = []
    lock = threading.Lock()

    def withdraw():
        resp = client.post(
            f"/api/accounts/{account['id']}/withdraw",
            json={"amount": 30000}  # each attempt tries to withdraw $300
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

    assert successes + failures == 3, "All requests should succeed or fail"
    assert successes <= 1, "At most one withdrawal should succeed"

    # Verify balance
    final = client.get(f"/api/accounts/{account['id']}")
    assert final.status_code == 200
    expected = 50000 - (successes * 30000)
    assert final.json()["balance"] == expected


def test_concurrent_transfers_from_same_source(alice, bob):
    """Two concurrent transfers from same source — both should succeed."""
    alice_account, alice_headers = alice
    bob_account, _ = bob

    # Create another recipient (carol)
    from app.database import SessionLocal
    from app.models import Account as AccountModel

    db = SessionLocal()
    try:
        carol = AccountModel(owner_name="UC2 Carol Concurrent", balance=0)
        db.add(carol)
        db.commit()
        db.refresh(carol)
        carol_id = carol.id
    finally:
        db.close()

    client = auth_client(alice_headers)

    results = []
    lock = threading.Lock()

    def transfer(dest_id):
        resp = client.post(
            "/api/transfers",
            json={
                "from_account_id": alice_account["id"],
                "to_account_id": dest_id,
                "amount": 15000
            }
        )
        with lock:
            results.append((resp.status_code, dest_id))

    threads = [
        threading.Thread(target=transfer, args=(bob_account["id"],)),
        threading.Thread(target=transfer, args=(carol_id,)),
    ]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    assert all(status == 200 for status, _ in results), "Both transfers should succeed"

    # Verify Alice lost 30000
    final = client.get(f"/api/accounts/{alice_account['id']}")
    assert final.status_code == 200
    assert final.json()["balance"] == 20000  # 50000 - 15000 - 15000
