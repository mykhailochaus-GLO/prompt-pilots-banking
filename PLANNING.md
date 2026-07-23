# PLANNING.md — Account & Transaction Ledger System

Plan for delivering the capstone described in
`docs/prompt-pilots-banking-operations.md`, with visual design from
`docs/design-system.md`.

## Goal

A working digital-bank system a live "customer" and a live "bank ops analyst"
can operate end to end, plus an OpenAPI spec — built by 4 students, each
implementing one use case with their Claude agent on top of this scaffolding.

## Tech stack

- Frontend: React + TypeScript + MUI (Vite), theme derived from the Revolut
  design tokens in `docs/design-system.md`
- Backend: Python FastAPI + SQLAlchemy, managed with `uv`
- Database: SQLite (`backend/bank.db`), no containers, runs locally on
  Ubuntu and Windows 11
- AI: Claude API (`anthropic` SDK, model `claude-opus-4-8`) for UC4

## Phases

### Phase 0 — Scaffolding (done)

- [x] All endpoints defined with Pydantic schemas; stubs return 501
- [x] DB schema (`accounts`, `transactions`) created on startup + seed script
- [x] Frontend shell: theme, nav, typed API client, 4 placeholder pages
- [x] OpenAPI spec auto-generated at `/openapi.json`
- [x] Smoke tests, setup docs for both OSes, `/setup` skill
- [x] Per-use-case implementation plans in `docs/plans/`

### Phase 1 — Parallel use-case implementation (4 students)

Each student works only in their owned files (see ownership map in
`CLAUDE.md`) and follows their plan:

| Student | Use case | Plan |
|---|---|---|
| 1 | Open account & see balance | `docs/plans/UC1-open-account-balance.md` |
| 2 | Deposit / withdraw / transfer (race-condition safe) | `docs/plans/UC2-money-movement.md` |
| 3 | Full transaction history | `docs/plans/UC3-transaction-history.md` |
| 4 | Ops dashboard + Claude suspicious-activity analysis | `docs/plans/UC4-ops-dashboard.md` |

Suggested order of merging if work is serialized: UC1 → UC2 → UC3 → UC4.
In parallel work this is not required — `app/seed.py` provides accounts and
transactions so UC2–UC4 can be built and demoed before UC1 lands.

### Phase 2 — Integration & demo prep

- [ ] Run all four flows end to end against one shared database
- [ ] Cross-UC checks: UC2 transactions appear in UC3 history and UC4 overview;
      UC1-created accounts usable in UC2
- [ ] Concurrency demo for UC2 (script in the UC2 plan)
- [ ] Architecture diagram reflecting what was actually built (rubric: 10 pts)
- [ ] Polish pass on the frontend against `docs/design-system.md`
- [ ] Dry-run the live demo without patching bugs mid-demo

## Integration points & risks

| Risk | Mitigation |
|---|---|
| UC2 and UC3 both edit `app/routers/transactions.py` | Each touches only their own handlers; merge carefully |
| UC2/UC3/UC4 need accounts before UC1 is done | `app/seed.py` seeds 3 accounts + transactions |
| Race condition requirement missed | Explicit strategy + concurrent test in UC2 plan; `database.py` documents the two safe approaches |
| Claude API key/quota issues during demo | `claude_client.is_configured()` lets UC4 degrade gracefully with a clear error message |
| Contract drift between backend and frontend | `schemas.py` + `api/client.ts` are extend-only; smoke test asserts all paths exist in OpenAPI |

## Rubric mapping (50 pts)

| Criterion | Pts | Where it's addressed |
|---|---|---|
| Functionality — use case coverage | 15 | Phases 1–2; Claude-powered UC in UC4 |
| Architecture diagram | 10 | Phase 2 deliverable — draw what was built |
| Frontend / usability | 10 | Design system theme + per-plan UI specs |
| Effective use of Claude Code | 10 | Each student drives their UC with an agent across backend + frontend; plans are agent-ready |
| Overall integration & polish | 5 | Phase 2 integration checks and demo dry-run |
