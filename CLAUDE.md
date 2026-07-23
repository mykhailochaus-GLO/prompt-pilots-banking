# CLAUDE.md — Account & Transaction Ledger System

Digital bank capstone project. Scaffolding is complete; four students each
implement one use case with their own Claude agent. **Before implementing
anything, read your use-case plan in `docs/plans/`.**

## Commands

All commands run from the repo root unless noted.

| Task | Command |
|---|---|
| Install everything | run the `/setup` skill, or follow `docs/setup-ubuntu.md` / `docs/setup-windows.md` |
| Run backend (port 8000) | `cd backend && uv run uvicorn app.main:app --reload` |
| Run frontend (port 5173) | `cd frontend && npm run dev` |
| Backend tests | `cd backend && uv run pytest` |
| Seed demo data | `cd backend && uv run python -m app.seed` |
| Frontend type-check + build | `cd frontend && npm run build` |
| OpenAPI docs | http://localhost:8000/docs (spec at `/openapi.json`) |

Both servers must run simultaneously; the Vite dev server proxies `/api/*` to
`http://localhost:8000` (see `frontend/vite.config.ts`).

## Architecture

- **Backend**: Python FastAPI + SQLAlchemy + SQLite (`backend/bank.db`, created
  automatically). Money is **integer cents** everywhere.
  - `app/main.py` — app entry, CORS, router registration, `/api/health`
  - `app/models.py` — `Account`, `Transaction` tables (shared schema)
  - `app/schemas.py` — Pydantic request/response models (**the frozen API contract**)
  - `app/routers/` — one router per endpoint group; stubs return 501
  - `app/services/claude_client.py` — Claude API stub for UC4
  - `app/seed.py` — demo data (3 accounts, 8 transactions incl. a suspicious burst)
- **Frontend**: React + TypeScript + MUI (Vite).
  - `src/theme.ts` — MUI theme from `docs/DESIGN.md` (Revolut-style tokens)
  - `src/api/client.ts` — typed API client mirroring `schemas.py`
  - `src/auth.tsx` — role context: `customer` (own account only) vs `ops`
    (full access). Sign-in on `src/pages/LoginPage.tsx` via
    `POST /api/auth/login`: customers use owner name + password (set by ops
    when opening the account); ops uses `OPS_USERNAME`/`OPS_PASSWORD` from
    `backend/.env` (default `ops`/`ops123`). Demo-grade: the login endpoint
    validates credentials but the rest of the API stays open (no tokens).
    Seeded customer passwords: `alice123`, `bob123`, `carol123`.
  - `src/App.tsx` — shell + role-based nav + routes (`/ops` is ops-only)
  - `src/pages/` — one page per use case (placeholders until implemented)
- **AI**: UC4 calls the Claude API via the official `anthropic` SDK, model
  `claude-opus-4-8`. Key comes from `backend/.env` (`ANTHROPIC_API_KEY`).

## Contract rules (all agents)

1. `backend/app/schemas.py`, the API paths, and `frontend/src/api/client.ts`
   are the **frozen contract**. You may extend (add fields/endpoints), never
   rename or change types of existing ones.
2. The DB schema in `models.py` is shared. Add columns/tables if needed; never
   alter or drop existing columns.
3. All amounts are integer cents. Use `formatCents()` on the frontend.
4. Replace only the `raise NOT_IMPLEMENTED` bodies in your own router and the
   content of your own page component.
5. **Role scoping**: every page must call `useAuth()` (from `src/auth.tsx`).
   For `customer` users, scope all views and actions to `user.accountId`;
   `ops` users get full functionality. Each UC plan has a
   "Role scoping" section with specifics.

## Ownership map

| Use case | Backend files | Frontend files | Plan |
|---|---|---|---|
| UC1 | `app/routers/accounts.py` | `src/pages/AccountsPage.tsx` | `docs/plans/UC1-open-account-balance.md` |
| UC2 | `app/routers/transactions.py` (deposit/withdraw/transfer) | `src/pages/MoneyMovementPage.tsx` | `docs/plans/UC2-money-movement.md` |
| UC3 | `app/routers/transactions.py` (`list_transactions` only) | `src/pages/HistoryPage.tsx` | `docs/plans/UC3-transaction-history.md` |
| UC4 | `app/routers/ops.py`, `app/services/claude_client.py` | `src/pages/OpsDashboardPage.tsx` | `docs/plans/UC4-ops-dashboard.md` |

Shared files (`main.py`, `models.py`, `schemas.py`, `database.py`, `App.tsx`,
`theme.ts`, `api/client.ts`, `auth.tsx`, `pages/LoginPage.tsx`): extend-only,
coordinate breaking changes with the team. UC2 and UC3 share `transactions.py` — touch only your own handlers.

## Key constraints

- **UC2 race condition (graded!)**: two concurrent withdrawals must never both
  succeed if only one is covered. See the concurrency note in
  `app/database.py` and the test recipe in the UC2 plan.
- **Design**: follow `docs/DESIGN.md` — pill buttons (48px), 20px card
  radius, no drop shadows, Inter font, cobalt `#494fdf` used sparingly, black
  nav bar / white content canvas.
- **Tests**: keep `backend/tests/test_smoke.py` green; add your own tests in
  new files under `backend/tests/`.
- Runs locally on Ubuntu and Windows 11 without containers — don't add Docker
  or OS-specific paths/commands.
