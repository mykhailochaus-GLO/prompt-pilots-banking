# UC3 — View my full transaction history

> As a customer, I want to view my full transaction history, so that I can
> track where my money went.

Read `CLAUDE.md` first (commands, contract rules, ownership map).

## Files you own

- `backend/app/routers/transactions.py` — ONLY the `list_transactions`
  handler (deposit/withdraw/transfer belong to UC2 — do not touch them)
- `frontend/src/pages/HistoryPage.tsx` — replace the placeholder
- New test file: `backend/tests/test_history.py`

## Backend — step by step

Implement `GET /api/accounts/{account_id}/transactions` in
`backend/app/routers/transactions.py`. Response model `TransactionPage`
(`items` + `total`) already exists in `app.schemas`.

1. Load the account by id; 404 `"Account not found"` if missing.
2. Base query:
   `db.query(Transaction).filter(Transaction.account_id == account_id)`.
3. `total = query.count()`.
4. `items = query.order_by(Transaction.created_at.desc(), Transaction.id.desc())
   .offset(offset).limit(limit).all()` — newest first; the id tiebreaker keeps
   ordering stable when timestamps are equal.
5. Return `TransactionPage(items=items, total=total)`.

`limit`/`offset` query params are already declared and validated in the stub
signature (limit 1–200, default 50).

### Tests (`backend/tests/test_history.py`)

Create test data through the DB session or (if UC1/UC2 are done) the API.
Simplest DB approach: import `SessionLocal`, `Account`, `Transaction` and
insert rows directly. Cover:

- unknown account → 404
- empty history → `{"items": [], "total": 0}`
- newest-first ordering
- pagination: with 5 transactions, `limit=2&offset=2` returns items 3–4
  and `total == 5`
- transactions of OTHER accounts are not included

## Frontend — step by step

Rewrite `frontend/src/pages/HistoryPage.tsx` using `listAccounts`,
`listTransactions`, `formatCents` from `../api/client`.

**Role scoping (required)** — read `src/auth.tsx` and call `useAuth()`:
- `user.role === 'customer'`: show ONLY their own history — skip the
  account picker entirely and use `user.accountId`.
- `user.role === 'ops'`: show the account picker as described below.

1. **Account picker** (ops only): `Select` populated from `listAccounts()`
   on mount (label: `"{owner_name} (#{id})"`). Auto-select the first account.
2. **History table**: on selection (and page change) call
   `listTransactions(accountId, limit, offset)`; render an MUI `Table` inside
   a Card with columns:
   - Date — `new Date(t.created_at).toLocaleString()`
   - Type — a `Chip`; color the label text: green (`#006400`) for
     `deposit`/`transfer_in`, red (`#e23b4a`) for `withdrawal`/`transfer_out`
   - Amount — `formatCents(t.amount)` prefixed `+` for incoming, `−` for
     outgoing
   - Counterparty — `#${t.counterparty_account_id}` or `—`
3. **Pagination**: MUI `TablePagination` wired to `total`; page size 10 or 25.
4. **States**: loading spinner, error Alert, and empty state
   ("No transactions yet").

## Acceptance criteria

- [ ] Selecting any account shows its full history, newest first
- [ ] Incoming vs outgoing amounts are visually distinct (+/− and color)
- [ ] Pagination works and shows the true total count
- [ ] Unknown account id → 404 from API
- [ ] `uv run pytest` fully green

## Manual test script

1. `cd backend && uv run python -m app.seed` (gives every account history).
2. Start both servers; open the History page.
3. Pick Carol — see the transfer_in and the three large withdrawals, newest
   first, red/green coded.
4. `curl "http://localhost:8000/api/accounts/3/transactions?limit=2"` →
   2 items, correct `total`.
