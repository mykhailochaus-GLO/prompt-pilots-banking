# Setup — Ubuntu (22.04 / 24.04, incl. WSL2)

Everything runs locally — no Docker required. You can also run the `/setup`
skill in Claude Code to do all of this automatically.

## 1. Install uv (Python package manager)

```bash
curl -LsSf https://astral.sh/uv/install.sh | sh
# restart your shell or:
source ~/.local/bin/env
uv --version
```

uv downloads a suitable Python automatically — no separate Python install needed.

## 2. Install Node.js (LTS ≥ 20)

```bash
# via nvm (recommended)
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
# restart your shell, then:
nvm install --lts
node --version   # v20+ expected
```

(Alternative: `sudo apt install nodejs npm` if your distro ships Node ≥ 20.)

## 3. Install project dependencies

From the repo root:

```bash
cd backend
uv sync                      # creates .venv and installs all Python deps
cp .env.example .env         # then edit .env: set ANTHROPIC_API_KEY (needed for UC4 only)
uv run python -m app.seed    # optional: demo data (3 accounts, 8 transactions)
cd ../frontend
npm install
```

## 4. Run the app (two terminals)

```bash
# Terminal 1 — backend on :8000
cd backend && uv run uvicorn app.main:app --reload

# Terminal 2 — frontend on :5173
cd frontend && npm run dev
```

Open http://localhost:5173 — the nav chip should say **API online**.
API docs: http://localhost:8000/docs

## 5. Verify

```bash
cd backend && uv run pytest          # all smoke tests pass
curl http://localhost:8000/api/health  # {"status":"ok"}
```

## Troubleshooting

- **`uv: command not found`** — restart the terminal or `source ~/.local/bin/env`.
- **Port already in use** — `uvicorn app.main:app --reload --port 8001` and
  update the proxy target in `frontend/vite.config.ts`.
- **"API offline" chip** — the backend isn't running or crashed; check
  terminal 1.
- **Reset the database** — stop the backend, delete `backend/bank.db`,
  restart, re-seed.
