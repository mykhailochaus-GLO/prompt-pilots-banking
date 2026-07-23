# UC2 Backend Implementation Plan

**Use Case**: Deposit, withdraw, and transfer money between accounts.

**File to implement**: `backend/app/routers/transactions.py` (three handlers: `deposit`, `withdraw`, `transfer`)

**Test file**: `backend/tests/test_money_movement.py` (new file)

**Graded requirement**: Two concurrent withdrawals must never both succeed if only one can be covered by the account balance — even under simultaneous requests. This is enforced via **atomic guarded UPDATE** at the database level.

---

## Overview: The Three Endpoints

| Endpoint | Method | Path | Request | Response | Notes |
|---|---|---|---|---|---|
| Deposit | POST | `/api/accounts/{account_id}/deposit` | `{ amount: int }` | `AccountOut` | Increases balance, records transaction. No race condition. |
| Withdraw | POST | `/api/accounts/{account_id}/withdraw` | `{ amount: int }` | `AccountOut` | Atomically checks balance & debits. Returns 404 or 409. |
| Transfer | POST | `/api/transfers` | `{ from_account_id, to_account_id, amount }` | `TransferResult` | Debits source, credits dest, records TWO transactions. Atomic. |

All amounts are **integer cents** (e.g., $10.50 = 1050).

---

## Part 1: Setup & Imports

Open `backend/app/routers/transactions.py`. It already has:

```python
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas import (
    AccountOut,
    AmountRequest,
    TransactionPage,
    TransferCreate,
    TransferResult,
)
```

**Add these imports** at the top:

```python
from sqlalchemy import update
from app.models import Account, Transaction, TransactionType
```

This gives you the SQLAlchemy update statement builder, the ORM models, and the transaction type enum.

---

## Part 2: Deposit Handler

**Location**: Replace the stub at line 30–33.

### Logic

1. Load the account by id
2. If missing → 404
3. Increment balance: `account.balance += payload.amount`
4. If the amount is > 0, create a `Transaction` row
5. Commit, refresh the account, return it

### Implementation

```python
@router.post("/accounts/{account_id}/deposit", response_model=AccountOut)
def deposit(account_id: int, payload: AmountRequest, db: Session = Depends(get_db)):
    """Deposit money into an account. Records a `deposit` transaction."""
    # Load the account
    account = db.query(Account).filter(Account.id == account_id).first()
    if not account:
        raise HTTPException(status_code=404, detail="Account not found")
    
    # Increase balance
    account.balance += payload.amount
    
    # Record the deposit transaction
    transaction = Transaction(
        account_id=account_id,
        type=TransactionType.deposit,
        amount=payload.amount,
    )
    db.add(transaction)
    
    # Commit and refresh
    db.commit()
    db.refresh(account)
    return account
```

### Why no race condition here?

Deposits always increase the account. Two concurrent deposits can't conflict — they both succeed and the final balance is correct (SQLite serializes writers).

---

## Part 3: Withdraw Handler

**Location**: Replace the stub at line 36–40.

### The Guarded UPDATE Pattern

The naive approach (read balance, check in Python, write) is **racy**: two requests can both read the old balance and both pass the check before either writes.

**Solution**: Use a **single atomic UPDATE** that combines the check and the write:

```sql
UPDATE accounts SET balance = balance - :amount
WHERE id = :id AND balance - :amount >= allowed_limit
```

If the WHERE condition matches, `rowcount == 1` (success). If not, `rowcount == 0` (either account missing or insufficient funds).

### Implementation

```python
@router.post("/accounts/{account_id}/withdraw", response_model=AccountOut)
def withdraw(account_id: int, payload: AmountRequest, db: Session = Depends(get_db)):
    """Withdraw money. Must never take the balance below allowed_limit,
    even under concurrent requests. Records a `withdrawal` transaction."""
    
    # Atomic guarded UPDATE: debit only if balance - amount >= allowed_limit
    result = db.execute(
        update(Account)
        .where(
            Account.id == account_id,
            Account.balance - payload.amount >= Account.allowed_limit,
        )
        .values(balance=Account.balance - payload.amount)
    )
    
    if result.rowcount == 1:
        # Debit succeeded. Record the transaction and return the updated account.
        transaction = Transaction(
            account_id=account_id,
            type=TransactionType.withdrawal,
            amount=payload.amount,
        )
        db.add(transaction)
        db.commit()
        
        # Reload and return the account
        account = db.query(Account).filter(Account.id == account_id).first()
        db.refresh(account)
        return account
    else:
        # rowcount == 0: the WHERE condition didn't match.
        # Decide: is it a missing account (404) or insufficient funds (409)?
        db.rollback()
        
        account = db.query(Account).filter(Account.id == account_id).first()
        if not account:
            raise HTTPException(status_code=404, detail="Account not found")
        else:
            raise HTTPException(status_code=409, detail="Insufficient funds")
```

### Why this works

- The UPDATE statement is executed entirely at the database level (atomically)
- If two concurrent requests both try to withdraw, one locks the row, the other waits
- The second request's WHERE clause will evaluate with the first request's updated balance
- Only one will satisfy the balance check; the other gets `rowcount == 0`
- No race condition possible

---

## Part 4: Transfer Handler

**Location**: Replace the stub at line 43–47.

### Logic

1. Validate `from_account_id != to_account_id` → 400
2. Load the destination account; 404 if missing
3. Debit the source using the same guarded UPDATE as withdraw → 404/409
4. Credit the destination (no guard needed; deposits always work)
5. Create TWO transaction rows (transfer_out on source, transfer_in on destination)
6. Commit once (ensures atomicity of both account updates + both transactions)
7. Return both accounts

### Implementation

```python
@router.post("/transfers", response_model=TransferResult)
def transfer(payload: TransferCreate, db: Session = Depends(get_db)):
    """Transfer money between two accounts atomically. Records a
    `transfer_out` on the source and a `transfer_in` on the destination."""
    
    # Validate: can't transfer to self
    if payload.from_account_id == payload.to_account_id:
        raise HTTPException(
            status_code=400,
            detail="Cannot transfer to the same account"
        )
    
    # Load destination account; 404 if missing
    to_account = db.query(Account).filter(Account.id == payload.to_account_id).first()
    if not to_account:
        raise HTTPException(status_code=404, detail="Destination account not found")
    
    # Atomically debit the source account
    result = db.execute(
        update(Account)
        .where(
            Account.id == payload.from_account_id,
            Account.balance - payload.amount >= Account.allowed_limit,
        )
        .values(balance=Account.balance - payload.amount)
    )
    
    if result.rowcount != 1:
        # Debit failed: distinguish 404 from 409
        db.rollback()
        
        from_account = db.query(Account).filter(Account.id == payload.from_account_id).first()
        if not from_account:
            raise HTTPException(status_code=404, detail="Source account not found")
        else:
            raise HTTPException(status_code=409, detail="Insufficient funds")
    
    # Debit succeeded. Now credit the destination.
    result = db.execute(
        update(Account)
        .where(Account.id == payload.to_account_id)
        .values(balance=Account.balance + payload.amount)
    )
    
    # Create TWO transaction rows
    transfer_out = Transaction(
        account_id=payload.from_account_id,
        type=TransactionType.transfer_out,
        amount=payload.amount,
        counterparty_account_id=payload.to_account_id,
    )
    transfer_in = Transaction(
        account_id=payload.to_account_id,
        type=TransactionType.transfer_in,
        amount=payload.amount,
        counterparty_account_id=payload.from_account_id,
    )
    db.add(transfer_out)
    db.add(transfer_in)
    
    # Single commit: both accounts updated + both transactions written atomically
    db.commit()
    
    # Reload both accounts to return their fresh state
    from_account = db.query(Account).filter(Account.id == payload.from_account_id).first()
    to_account = db.query(Account).filter(Account.id == payload.to_account_id).first()
    
    return TransferResult(from_account=from_account, to_account=to_account)
```

### Why this is atomic

1. The guarded UPDATE on the source is atomic at the DB level
2. The credit UPDATE is a simple increment (always succeeds once source is debited)
3. Both transaction rows are added to the session before commit
4. **Single `db.commit()`** writes all four operations (2 UPDATEs + 2 INSERTs) in one transaction
5. If any step fails, the entire transfer is rolled back — no half-completed transfers

---

## Part 5: Testing

Create a new file: `backend/tests/test_money_movement.py`

### Test fixtures

```python
import pytest
import threading
from fastapi.testclient import TestClient
from app.main import app
from app.database import SessionLocal
from app.models import Account, Transaction, TransactionType


@pytest.fixture(scope="function")
def client():
    """Isolated TestClient for each test."""
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="function")
def db_session():
    """Direct database session for test setup."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
```

### Test cases

#### 1. Deposit increases balance and records transaction

```python
def test_deposit_increases_balance(client):
    # Create account via API (assumes UC1 is done) or use direct DB
    acc_resp = client.post(
        "/api/accounts",
        json={"owner_name": "Test User", "initial_deposit": 0}
    )
    assert acc_resp.status_code == 201
    acc_id = acc_resp.json()["id"]
    
    # Deposit $50
    resp = client.post(
        f"/api/accounts/{acc_id}/deposit",
        json={"amount": 5000}  # cents
    )
    assert resp.status_code == 200
    assert resp.json()["balance"] == 5000
    
    # Verify transaction was recorded
    txn_resp = client.get(f"/api/accounts/{acc_id}/transactions")
    assert txn_resp.status_code == 200
    items = txn_resp.json()["items"]
    assert len(items) >= 1
    assert items[0]["type"] == "deposit"
    assert items[0]["amount"] == 5000
```

#### 2. Withdraw decreases balance and records transaction

```python
def test_withdraw_decreases_balance(client):
    # Create account with initial $100
    acc_resp = client.post(
        "/api/accounts",
        json={"owner_name": "Test User", "initial_deposit": 10000}
    )
    acc_id = acc_resp.json()["id"]
    
    # Withdraw $30
    resp = client.post(
        f"/api/accounts/{acc_id}/withdraw",
        json={"amount": 3000}
    )
    assert resp.status_code == 200
    assert resp.json()["balance"] == 7000
    
    # Verify transaction
    txn_resp = client.get(f"/api/accounts/{acc_id}/transactions")
    items = txn_resp.json()["items"]
    withdrawal = next((t for t in items if t["type"] == "withdrawal"), None)
    assert withdrawal is not None
    assert withdrawal["amount"] == 3000
```

#### 3. Withdraw more than balance + overdraft → 409

```python
def test_withdraw_insufficient_funds(client):
    # Create account with $50, no overdraft allowed
    acc_resp = client.post(
        "/api/accounts",
        json={"owner_name": "Test", "initial_deposit": 5000, "allowed_limit": 0}
    )
    acc_id = acc_resp.json()["id"]
    
    # Try to withdraw $100 (more than available)
    resp = client.post(
        f"/api/accounts/{acc_id}/withdraw",
        json={"amount": 10000}
    )
    assert resp.status_code == 409
    assert "Insufficient funds" in resp.json()["detail"]
    
    # Verify balance unchanged
    acc = client.get(f"/api/accounts/{acc_id}").json()
    assert acc["balance"] == 5000
```

#### 4. Withdraw within overdraft limit succeeds

```python
def test_withdraw_within_overdraft_limit(client):
    # Create account with $50, -$30 overdraft allowed
    acc_resp = client.post(
        "/api/accounts",
        json={"owner_name": "Test", "initial_deposit": 5000, "allowed_limit": -3000}
    )
    acc_id = acc_resp.json()["id"]
    
    # Withdraw $70 (would go to -$20, which is within -$30 limit)
    resp = client.post(
        f"/api/accounts/{acc_id}/withdraw",
        json={"amount": 7000}
    )
    assert resp.status_code == 200
    assert resp.json()["balance"] == -2000
```

#### 5. Transfer moves money and records both transactions

```python
def test_transfer_moves_money(client):
    # Create two accounts
    alice_resp = client.post(
        "/api/accounts",
        json={"owner_name": "Alice", "initial_deposit": 10000}
    )
    bob_resp = client.post(
        "/api/accounts",
        json={"owner_name": "Bob", "initial_deposit": 5000}
    )
    alice_id = alice_resp.json()["id"]
    bob_id = bob_resp.json()["id"]
    
    # Transfer $20 from Alice to Bob
    resp = client.post(
        "/api/transfers",
        json={"from_account_id": alice_id, "to_account_id": bob_id, "amount": 2000}
    )
    assert resp.status_code == 200
    
    # Verify both accounts updated
    assert resp.json()["from_account"]["balance"] == 8000
    assert resp.json()["to_account"]["balance"] == 7000
    
    # Verify transaction rows on both accounts
    alice_txns = client.get(f"/api/accounts/{alice_id}/transactions").json()["items"]
    bob_txns = client.get(f"/api/accounts/{bob_id}/transactions").json()["items"]
    
    # Alice has transfer_out
    transfer_out = next((t for t in alice_txns if t["type"] == "transfer_out"), None)
    assert transfer_out is not None
    assert transfer_out["amount"] == 2000
    assert transfer_out["counterparty_account_id"] == bob_id
    
    # Bob has transfer_in
    transfer_in = next((t for t in bob_txns if t["type"] == "transfer_in"), None)
    assert transfer_in is not None
    assert transfer_in["amount"] == 2000
    assert transfer_in["counterparty_account_id"] == alice_id
```

#### 6. Self-transfer → 400

```python
def test_transfer_to_self_fails(client):
    acc_resp = client.post(
        "/api/accounts",
        json={"owner_name": "Test", "initial_deposit": 10000}
    )
    acc_id = acc_resp.json()["id"]
    
    resp = client.post(
        "/api/transfers",
        json={"from_account_id": acc_id, "to_account_id": acc_id, "amount": 1000}
    )
    assert resp.status_code == 400
    assert "Cannot transfer to the same account" in resp.json()["detail"]
```

#### 7. Transfer from non-existent account → 404

```python
def test_transfer_from_missing_account(client):
    acc_resp = client.post(
        "/api/accounts",
        json={"owner_name": "Test", "initial_deposit": 5000}
    )
    acc_id = acc_resp.json()["id"]
    
    resp = client.post(
        "/api/transfers",
        json={"from_account_id": 99999, "to_account_id": acc_id, "amount": 1000}
    )
    assert resp.status_code == 404
    assert "Source account not found" in resp.json()["detail"]
```

#### 8. Transfer to non-existent account → 404

```python
def test_transfer_to_missing_account(client):
    acc_resp = client.post(
        "/api/accounts",
        json={"owner_name": "Test", "initial_deposit": 5000}
    )
    acc_id = acc_resp.json()["id"]
    
    resp = client.post(
        "/api/transfers",
        json={"from_account_id": acc_id, "to_account_id": 99999, "amount": 1000}
    )
    assert resp.status_code == 404
    assert "Destination account not found" in resp.json()["detail"]
```

#### 9. Concurrent withdrawals (GRADED REQUIREMENT) ⭐

```python
def test_concurrent_withdrawals_never_overdraw(client):
    """Two concurrent withdrawals must never both succeed if only one is covered.
    
    This test verifies the guarded UPDATE prevents race conditions.
    """
    # Create account with $100, no overdraft
    acc_resp = client.post(
        "/api/accounts",
        json={"owner_name": "Race Test", "initial_deposit": 10000, "allowed_limit": 0}
    )
    acc_id = acc_resp.json()["id"]
    
    # Attempt two concurrent withdrawals of $60 each (only one can succeed)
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
    
    # Exactly one should succeed (200), one should fail (409)
    assert sorted(results) == [200, 409], f"Expected [200, 409], got {sorted(results)}"
    
    # Final balance must be exactly $40 (original $100 - $60)
    final_balance = client.get(f"/api/accounts/{acc_id}").json()["balance"]
    assert final_balance == 4000, f"Expected 4000, got {final_balance}"
```

#### 10. Concurrent transfers (variation)

```python
def test_concurrent_transfers_atomic(client):
    """Multiple concurrent transfers should all be atomic."""
    # Create three accounts
    accounts = []
    for i in range(3):
        resp = client.post(
            "/api/accounts",
            json={"owner_name": f"User {i}", "initial_deposit": 10000}
        )
        accounts.append(resp.json()["id"])
    
    source_id, dest1_id, dest2_id = accounts
    
    # Two concurrent transfers from the source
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
    
    # Both should succeed (source has $100, each transfer is $60)
    assert all(status == 200 for status, _ in results)
    
    # Source balance should be $100 - $60 - $60 = -$20
    source_balance = client.get(f"/api/accounts/{source_id}").json()["balance"]
    assert source_balance == -2000
    
    # Each destination should have received $60
    for dest_id in [dest1_id, dest2_id]:
        balance = client.get(f"/api/accounts/{dest_id}").json()["balance"]
        assert balance == 16000  # $100 + $60
```

---

## Part 6: Running the tests

### Install dependencies (if not already done)
```bash
cd backend
uv sync  # installs pytest, httpx, and other dev dependencies
```

### Run all tests
```bash
uv run pytest
```

### Run only money-movement tests
```bash
uv run pytest tests/test_money_movement.py -v
```

### Run the concurrency test in isolation (to verify race-condition safety)
```bash
uv run pytest tests/test_money_movement.py::test_concurrent_withdrawals_never_overdraw -v
```

### Run with coverage
```bash
uv run pytest tests/test_money_movement.py --cov=app.routers --cov-report=term-missing
```

**Expected output**: All 10 tests pass. The smoke tests in `test_smoke.py` should also pass (your endpoints no longer return 501).

---

## Part 7: Debugging & troubleshooting

### "rowcount is always 0" in withdraw
- Check: is the account id correct?
- Check: is the account balance actually high enough?
- Check: is `allowed_limit` set correctly? (use `<= 0`, not `>= 0`)
- Add a temporary `print()` to log the UPDATE statement and actual balance before/after

### "Concurrent test doesn't reliably fail one withdrawal"
- This suggests the guarded UPDATE isn't working atomically
- Verify SQLite pragma is enabled: check `database.py` has `PRAGMA foreign_keys=ON`
- Make sure you're using `db.execute(update(...))`, not ORM-level updates
- Verify the WHERE clause includes both conditions (id AND balance check)

### "Transfer succeeds but transaction rows don't appear"
- Check: did you call `db.add()` on both transaction objects?
- Check: did you `db.commit()` once (not twice)?
- Check: are you querying the transactions AFTER commit?

### "Transfer fails on insufficient funds but dest account is still credited"
- This should not happen if you use a single `db.commit()`
- If it does, you may have called `db.commit()` after crediting but before debiting
- Reorder: debit source → credit dest → add transactions → **single commit**

---

## Part 8: Summary checklist

- [ ] Imports added: `update`, `Account`, `Transaction`, `TransactionType`
- [ ] Deposit handler implemented (3 handlers total)
- [ ] Withdraw handler implemented with guarded UPDATE
- [ ] Transfer handler implemented with two atomic updates + two transactions
- [ ] `test_money_movement.py` created with 10 test cases
- [ ] Concurrency test validates race-condition safety
- [ ] All tests pass: `uv run pytest`
- [ ] Smoke tests still pass
- [ ] Manual test flow works (seed → deposit/withdraw/transfer → success)

---

## Notes on the guarded UPDATE pattern

The key insight is that SQLite (and most databases) allow you to combine the check and the write in a **single atomic statement**:

```sql
UPDATE accounts SET balance = balance - amount
WHERE id = ? AND balance - amount >= allowed_limit
```

This is **better** than the `BEGIN IMMEDIATE` approach mentioned in `database.py` because:
1. It's simpler (no explicit transaction management)
2. It doesn't require a read beforehand (no race window)
3. The logic is entirely at the database level (clearer intent)

The tradeoff: you must query afterward to distinguish "account missing" from "insufficient funds" — but that's a one-line query and only happens on failure (rare).

---

## Expected behavior after implementation

```bash
# Terminal 1
cd backend && uv run uvicorn app.main:app --reload

# Terminal 2
cd backend && uv run python -m app.seed
uv run pytest tests/test_money_movement.py -v

# Output:
# test_deposit_increases_balance PASSED
# test_withdraw_decreases_balance PASSED
# test_withdraw_insufficient_funds PASSED
# test_withdraw_within_overdraft_limit PASSED
# test_transfer_moves_money PASSED
# test_transfer_to_self_fails PASSED
# test_transfer_from_missing_account PASSED
# test_transfer_to_missing_account PASSED
# test_concurrent_withdrawals_never_overdraw PASSED ✅ (graded requirement)
# test_concurrent_transfers_atomic PASSED
# ===================== 10 passed in X.XXs =====================
```

All endpoints now return 2xx/4xx instead of 501. The smoke test catches this and you're ready for frontend.
