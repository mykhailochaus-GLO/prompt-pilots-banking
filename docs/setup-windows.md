# Setup — Windows 11

Everything runs locally — no Docker/WSL required (native Windows works).
Commands below are for **PowerShell**. You can also run the `/setup` skill in
Claude Code to do all of this automatically.

## 1. Install uv (Python package manager)

```powershell
powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"
# close and reopen the terminal, then:
uv --version
```

uv downloads a suitable Python automatically — no separate Python install needed.

## 2. Install Node.js (LTS ≥ 20)

Either download the LTS installer from https://nodejs.org, or:

```powershell
winget install OpenJS.NodeJS.LTS
# reopen the terminal
node --version   # v20+ expected
```

## 3. Install project dependencies

From the repo root:

```powershell
cd backend
uv sync                          # creates .venv and installs all Python deps
Copy-Item .env.example .env      # then edit .env: set ANTHROPIC_API_KEY (needed for UC4 only)
uv run python -m app.seed        # optional: demo data (3 accounts, 8 transactions)
cd ..\frontend
npm install
```

## 4. Run the app (two terminals)

```powershell
# Terminal 1 — backend on :8000
cd backend; uv run uvicorn app.main:app --reload

# Terminal 2 — frontend on :5173
cd frontend; npm run dev
```

Open http://localhost:5173 — the nav chip should say **API online**.
API docs: http://localhost:8000/docs

## 5. Verify

```powershell
cd backend; uv run pytest                                  # all smoke tests pass
Invoke-RestMethod http://localhost:8000/api/health         # status: ok
```

## Troubleshooting

- **`uv` not recognized** — reopen the terminal (the installer updates PATH),
  or add `%USERPROFILE%\.local\bin` to PATH manually.
- **Script execution disabled** — run PowerShell commands with
  `-ExecutionPolicy ByPass` as shown, or use `cmd`.
- **Port already in use** — `uv run uvicorn app.main:app --reload --port 8001`
  and update the proxy target in `frontend/vite.config.ts`.
- **"API offline" chip** — the backend isn't running or crashed; check
  terminal 1.
- **Reset the database** — stop the backend, delete `backend\bank.db`,
  restart, re-seed.
