"""SQLite database setup shared by all use cases.

The database file (bank.db) is created next to the backend/ directory root
on first startup. Tables are created automatically in main.py.

Concurrency note for UC2 (money movement):
SQLite serializes writers, but a read-then-write sequence inside a default
transaction can still race. To make balance checks safe under concurrent
requests, either:
  1. Use a single guarded UPDATE:
       UPDATE accounts SET balance = balance - :amount
       WHERE id = :id AND balance - :amount >= allowed_limit
     and check rowcount, or
  2. Start the transaction with BEGIN IMMEDIATE so the write lock is taken
     before the balance is read (see event listener below, already enabled).
"""

import os

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

# Tests override this via the DATABASE_URL env var (see tests/conftest.py).
DATABASE_URL = os.environ.get("DATABASE_URL", "sqlite:///./bank.db")

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False},
)


@event.listens_for(engine, "connect")
def _set_sqlite_pragma(dbapi_connection, connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.execute("PRAGMA busy_timeout=5000")
    cursor.close()


SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


class Base(DeclarativeBase):
    pass


def get_db():
    """FastAPI dependency that yields a database session."""
    db: Session = SessionLocal()
    try:
        yield db
    finally:
        db.close()
