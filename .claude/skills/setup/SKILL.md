---
name: setup
description: Install all project dependencies (uv, Node, backend, frontend) and verify the app runs. Use when the user asks to set up, install, or bootstrap the project, or when dependencies are missing. Works on Ubuntu/WSL and Windows 11.
---

# Project setup

Install everything the Account & Transaction Ledger System needs and verify it
works. All steps run from the repo root. Detect the OS first:

- Linux/WSL (bash available) → use the **Ubuntu** commands
- Windows 11 (PowerShell) → use the **Windows** commands

Report progress after each numbered step. If a step is already satisfied
(tool present, deps installed), say so and skip it — the whole skill is
idempotent.

## 1. Ensure uv is installed

Check: `uv --version`

If missing:
- Ubuntu: `curl -LsSf https://astral.sh/uv/install.sh | sh` then
  `source ~/.local/bin/env` (and tell the user to restart their shell later).
- Windows: `powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"`
  then tell the user to reopen the terminal if `uv` still isn't found.

uv provisions Python itself; do not install Python separately.

## 2. Ensure Node.js ≥ 20 is installed

Check: `node --version` (must be v20+).

If missing or too old, ask the user before installing system-wide:
- Ubuntu: recommend nvm
  (`curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash`
  then `nvm install --lts`).
- Windows: `winget install OpenJS.NodeJS.LTS` (needs a terminal restart).

## 3. Backend dependencies

```
cd backend
uv sync
```

Then create the env file if it doesn't exist:
- Ubuntu: `cp -n .env.example .env`
- Windows: `if (-not (Test-Path .env)) { Copy-Item .env.example .env }`

Remind the user: `ANTHROPIC_API_KEY` in `backend/.env` is only needed for the
UC4 Claude analysis; leave it empty otherwise.

## 4. Frontend dependencies

```
cd frontend
npm install
```

## 5. Seed demo data (optional but recommended)

```
cd backend
uv run python -m app.seed
```

Idempotent — skips if accounts already exist.

## 6. Verify

1. `cd backend && uv run pytest` — all tests must pass.
2. Start the backend in the background
   (`uv run uvicorn app.main:app --port 8000`), request
   `http://localhost:8000/api/health`, expect `{"status":"ok"}`, then stop it.
3. `cd frontend && npm run build` — must compile without errors.

## 7. Report

Summarize what was installed vs already present, whether tests passed, and
print the two run commands:

```
cd backend  && uv run uvicorn app.main:app --reload   # API on :8000
cd frontend && npm run dev                            # UI  on :5173
```
