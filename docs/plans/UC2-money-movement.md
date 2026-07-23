# UC2 — Deposit, withdraw, and transfer money

> As a customer, I want to deposit, withdraw, and transfer money to another
> account. **Two concurrent withdrawals must never both succeed if only one of
> them can be covered by the balance — an account must never go below its
> allowed limit due to a race condition, even under simultaneous requests.**

The bolded requirement is explicitly graded. Read `CLAUDE.md` first.

## Files you own

- `backend/app/routers/transactions.py` — ONLY the `deposit`, `withdraw`,
  `transfer` handlers (the `list_transactions` handler belongs to UC3 —
  do not touch it)
- `frontend/src/pages/MoneyMovementPage.tsx` — replace the placeholder
- New test file: `backend/tests/test_money_movement.py`

## The race-condition strategy (read before coding)

A naive implementation — read balance, check in Python, write new balance —
is racy: two requests can both read the old balance and both pass the check.
Use a **single guarded UPDATE** so the check and the write are one atomic
statement executed inside SQLite:

```python
from sqlalchemy import update
from app.models import Account

result = db.execute(
    update(Account)
    .where(
        Account.id == account_id,
        Account.balance - amount >= Account.allowed_limit,
    )
    .values(balance=Account.balance - amount)
)
if result.rowcount == 0:
    db.rollback()
    # distinguish: account missing (404) vs insufficient funds (409)
```

`rowcount == 1` means the debit succeeded atomically; `0` means either the
account doesn't exist or funds were insufficient — query the account after the
rollback to decide between 404 and 409. (`app/database.py` also documents the
alternative `BEGIN IMMEDIATE` approach; the guarded UPDATE is simpler — use it.)

## Backend — step by step

### 1. `POST /api/accounts/{account_id}/deposit`

1. Load the account; 404 if missing.
2. `account.balance += payload.amount`.
3. Add a `Transaction(account_id=..., type=TransactionType.deposit,
   amount=payload.amount)`.
4. Commit, refresh, return the account.

### 2. `POST /api/accounts/{account_id}/withdraw`

1. Run the guarded UPDATE above with `amount=payload.amount`.
2. If `rowcount == 0`: rollback, then load the account — missing → 404;
   otherwise → `HTTPException(409, "Insufficient funds")`.
3. On success add a `Transaction(type=TransactionType.withdrawal, ...)`,
   commit, and return the freshly loaded account.

### 3. `POST /api/transfers`

1. Validate `from_account_id != to_account_id`
   (400 "Cannot transfer to the same account").
2. Verify the destination account exists → else 404.
3. Debit the source with the same guarded UPDATE (404/409 as above).
4. Credit the destination
   (`update(Account).where(Account.id == to_id).values(balance=Account.balance + amount)`).
5. Add TWO transactions in the same commit:
   - source: `type=transfer_out`, `counterparty_account_id=to_id`
   - destination: `type=transfer_in`, `counterparty_account_id=from_id`
6. Commit once at the end so the whole transfer is atomic; return
   `TransferResult(from_account=..., to_account=...)`.

### Tests (`backend/tests/test_money_movement.py`)

Basic cases: deposit increases balance and records a transaction; withdraw
decreases; overdraw → 409; withdraw within a negative `allowed_limit` works;
transfer moves money and writes both transaction rows; self-transfer → 400.

**Concurrency test (required)** — hit the real server with parallel threads:

```python
import threading

def test_concurrent_withdrawals_never_overdraw(client):
    acc = client.post("/api/accounts",
                      json={"owner_name": "Race", "initial_deposit": 10_000}).json()
    results = []
    def w():
        results.append(
            client.post(f"/api/accounts/{acc['id']}/withdraw",
                        json={"amount": 6_000}).status_code)
    threads = [threading.Thread(target=w) for _ in range(2)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert sorted(results) == [200, 409]          # exactly one succeeds
    balance = client.get(f"/api/accounts/{acc['id']}").json()["balance"]
    assert balance == 4_000
```

## Frontend — step by step

Rewrite `frontend/src/pages/MoneyMovementPage.tsx` using `deposit`,
`withdraw`, `transfer`, `listAccounts`, `formatCents` from `../api/client`.

**Role scoping (required)** — read `src/auth.tsx` and call `useAuth()`:
- `user.role === 'customer'`: the acting account is ALWAYS
  `user.accountId` — deposit/withdraw target it, and the transfer "From"
  is locked to it (render it as fixed text, not a select). Only the
  transfer "To" dropdown lists other accounts.
- `user.role === 'ops'`: all account selects are free, as described below.

1. Load accounts on mount for the dropdowns (`Select` with
   `"{owner_name} — {formatCents(balance)}"` items).
2. Three sections (Cards side by side on desktop, stacked on mobile):
   - **Deposit**: account select + dollar amount `TextField` + pill Button
   - **Withdraw**: same fields
   - **Transfer**: from-select, to-select, amount
3. Convert dollars → cents with `Math.round(parseFloat(v) * 100)`; disable
   submit while pending.
4. On success: show a success `Alert`/`Snackbar` with the new balance and
   refresh the account dropdowns. On failure show the backend `detail`
   ("Insufficient funds" etc.) in an error Alert — this message quality is
   part of the usability grade.

## Acceptance criteria

- [ ] Deposit, withdraw, transfer all work from the UI with clear feedback
- [ ] Overdraw attempt returns 409 and the UI shows "Insufficient funds"
- [ ] Transfer writes `transfer_out` + `transfer_in` rows with counterparties
- [ ] The concurrency test passes: exactly one of two simultaneous
      withdrawals succeeds
- [ ] `uv run pytest` fully green

## Manual test script

1. Seed data: `cd backend && uv run python -m app.seed`.
2. Start both servers; open Move Money page.
3. Deposit $50 to Alice → success message, balance up by $50.
4. Withdraw more than Bob's balance+overdraft → error "Insufficient funds".
5. Transfer $20 Alice → Bob → both balances change; check both appear later
   in UC3 history / UC4 overview.
