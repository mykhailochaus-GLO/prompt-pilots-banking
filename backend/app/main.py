"""FastAPI application entry point.

Run locally:  cd backend && uv run uvicorn app.main:app --reload
OpenAPI docs: http://localhost:8000/docs
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.bootstrap import ensure_users
from app.database import Base, engine
from app import models  # noqa: F401 — registers models with Base before create_all
from app.routers import accounts, auth, ops, transactions

app = FastAPI(
    title="Account & Transaction Ledger System",
    description=(
        "Digital bank backend — capstone scaffolding. "
        "Each endpoint group is owned by one use-case student; "
        "unimplemented endpoints return 501."
    ),
    version="0.1.0",
)

# Vite dev server origins (frontend runs on 5173 by default).
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Create tables on startup (simple approach — no migrations needed locally),
# then migrate legacy credentials and make sure a Bank Operations user exists.
Base.metadata.create_all(bind=engine)
ensure_users(engine)

app.include_router(auth.router)
app.include_router(accounts.router)
app.include_router(transactions.router)
app.include_router(ops.router)


@app.get("/api/health", tags=["shared"])
def health():
    return {"status": "ok"}
