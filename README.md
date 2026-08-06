# LedgerBank — Account & Transaction Ledger System

A digital-bank backend + frontend built as a team capstone: customers can open
accounts, move money safely, and review their history; a bank ops analyst gets
a real-time dashboard with **Claude-powered suspicious-activity detection**.

Full problem statement: [`docs/prompt-pilots-banking-operations.md`](docs/prompt-pilots-banking-operations.md)

## Tech stack

| Layer | Tech |
|---|---|
| Frontend | React + TypeScript + MUI (Vite), Revolut-inspired design system |
| Backend | Python FastAPI + SQLAlchemy (managed with `uv`) |
| Database | SQLite — zero-config local file (`backend/bank.db`) |
| AI | Claude API (`claude-opus-4-8`) for fraud/anomaly analysis |

Runs locally on **Ubuntu** and **Windows 11** — no containers.

## Quickstart

Prerequisites: [uv](https://docs.astral.sh/uv/) and Node.js ≥ 20.
Detailed instructions: [`docs/setup-ubuntu.md`](docs/setup-ubuntu.md) ·
[`docs/setup-windows.md`](docs/setup-windows.md)

```bash
# 1. Backend deps + demo data
cd backend
uv sync
cp .env.example .env            # Windows: Copy-Item .env.example .env
uv run python -m app.seed

# 2. Frontend deps
cd ../frontend
npm install

# 3. Run (two terminals)
cd backend  && uv run uvicorn app.main:app --reload    # http://localhost:8000
cd frontend && npm run dev                             # http://localhost:5173
```

- App: http://localhost:5173
- OpenAPI docs: http://localhost:8000/docs (spec: `/openapi.json`)
- Tests: `cd backend && uv run pytest`

**Demo sign-ins** (after seeding) — one login form for everybody, all
credentials stored in the `users` table: Bank Operations — `ops` / `ops123`
(first-run values come from `backend/.env`); customers — `Alice Johnson` /
`alice123`, `Bob Smith` / `bob123`, `Carol Diaz` / `carol123`. New customer
accounts (and their logins) are opened by Bank Operations inside the app.

Set `ANTHROPIC_API_KEY` in `backend/.env` to enable the Claude analysis on the
Ops Dashboard (everything else works without it).

## Project structure

```
├── CLAUDE.md            # guide for AI agents (commands, contract, ownership)
├── PLANNING.md          # overall delivery plan and rubric mapping
├── docs/
│   ├── plans/           # step-by-step implementation plan per use case
│   ├── DESIGN.md        # visual design tokens (colors, type, components)
│   ├── release.md       # how to cut and publish a release
│   └── setup-*.md       # OS-specific setup guides
├── backend/             # FastAPI app (app/routers, app/services, tests)
└── frontend/            # React app (src/pages, src/api, src/theme.ts)
```

## Team workflow

The scaffolding ships every endpoint (returning 501), the DB schema, and empty
frontend pages. Four students each own one use case and implement it end to
end with their Claude agent:

1. **UC1** — open account & see balance
2. **UC2** — deposit / withdraw / transfer (race-condition safe)
3. **UC3** — full transaction history
4. **UC4** — ops dashboard + Claude suspicious-activity analysis

Start with your plan in [`docs/plans/`](docs/plans/) and the rules in
[`CLAUDE.md`](CLAUDE.md).

## Releases

Push a `stable/vX.Y.Z` tag and GitHub Actions validates, packages and publishes
the release. See [`docs/release.md`](docs/release.md).
