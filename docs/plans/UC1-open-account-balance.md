# UC1 — Open an account and see my current balance

> As a customer, I want to open an account and see my current balance, so that
> I always know where I stand financially.

Read `CLAUDE.md` first (commands, contract rules, ownership map).

## Files you own

- `backend/app/routers/accounts.py` — replace the 501 stubs
- `frontend/src/pages/AccountsPage.tsx` — replace the placeholder
- New test file: `backend/tests/test_accounts.py`

Do NOT edit `schemas.py`, `models.py`, or other students' routers/pages
except to add (never change) things, and only if truly needed.

## Backend — step by step

Implement the three handlers in `backend/app/routers/accounts.py`. The
schemas (`AccountCreate`, `AccountOut`) and models (`Account`, `Transaction`)
already exist — import from `app.schemas` and `app.models`.

### 1. `POST /api/accounts` — create_account

1. Create an `Account` with `owner_name=payload.owner_name`,
   `balance=payload.initial_deposit`, `allowed_limit=payload.allowed_limit`.
2. If `payload.initial_deposit > 0`, also create a `Transaction` with
   `type=TransactionType.deposit`, `amount=payload.initial_deposit`,
   `account_id=<new account id>` (call `db.flush()` after adding the account
   to get its id).
3. `db.commit()`, `db.refresh(account)`, return the account
   (FastAPI serializes it via `response_model=AccountOut`).
4. Status code is already 201 in the decorator.

### 2. `GET /api/accounts` — list_accounts

Return `db.query(Account).order_by(Account.id).all()`.

### 3. `GET /api/accounts/{account_id}` — get_account

Query by primary key; if not found,
`raise HTTPException(status_code=404, detail="Account not found")`.
Otherwise return the account.

### Tests (`backend/tests/test_accounts.py`)

Use `fastapi.testclient.TestClient` like in `tests/test_smoke.py`. Cover:

- create account with initial deposit → 201, balance equals deposit
- create account without deposit → balance 0, no transaction created
- list returns the created accounts
- get by id returns correct balance; unknown id → 404
- validation: empty `owner_name` → 422, negative `initial_deposit` → 422

Run: `cd backend && uv run pytest`

## Frontend — step by step

Rewrite `frontend/src/pages/AccountsPage.tsx` (delete the `PagePlaceholder`
usage). Use functions from `../api/client` (`listAccounts`, `createAccount`,
`formatCents`) and MUI components. Follow `docs/design-system.md`:
cards with 20px radius + hairline border (the theme does this automatically),
pill buttons, cobalt `#494fdf` only as small accents.

1. **Account list**: on mount, call `listAccounts()`; render a responsive grid
   (`Grid` or `Box` with CSS grid) of `Card`s. Each card shows `owner_name`
   (Typography h5), the balance via `formatCents(account.balance)` in large
   type (h3), account id and created date as caption text.
2. **Open account form**: a `Card` (or `Dialog` opened by a "Open account"
   button) with:
   - `TextField` "Owner name" (required)
   - `TextField` "Initial deposit" in **dollars**; convert to cents with
     `Math.round(parseFloat(value) * 100)` before sending
   - Submit `Button` (variant="contained") calling `createAccount(...)`,
     then refresh the list and clear the form.
3. **States**: loading (`CircularProgress`), error (`Alert severity="error"`
   showing `err.response?.data?.detail ?? 'Request failed'`), and an empty
   state ("No accounts yet — open the first one").
4. A "Refresh" text button that re-fetches balances (this is how a customer
   "sees my current balance" after UC2 operations).

## Acceptance criteria

- [ ] A user can open an account from the UI and immediately see it listed
      with the correct balance
- [ ] Initial deposit shows up as a `deposit` transaction (visible later in
      UC3 history)
- [ ] Balances display as currency (e.g. `$2,500.00`), never raw cents
- [ ] Unknown account id returns 404 from the API
- [ ] `uv run pytest` passes, including the smoke tests
- [ ] UI works without any narration — labels and buttons self-explanatory

## Manual test script

1. `cd backend && uv run uvicorn app.main:app --reload` and
   `cd frontend && npm run dev` in another terminal.
2. Open http://localhost:5173 — Accounts page loads, "API online" chip green.
3. Open an account "Dana" with $100 deposit → card appears with $100.00.
4. `curl http://localhost:8000/api/accounts` → JSON includes Dana with
   `balance: 10000`.
5. Check http://localhost:8000/docs — the three account endpoints respond.
