"""Database bootstrap: user rows and the legacy-credentials migration.

Credentials used to live in two places — `accounts.password_hash` for customers
and OPS_USERNAME / OPS_PASSWORD in backend/.env for Bank Operations. Both now
live in the `users` table (app/models.py), so `ensure_users()`:

  1. gives every account without a user row one, reusing its legacy
     `accounts.password_hash` when that column is still present;
  2. drops the legacy column once it has been copied over;
  3. creates the first ops user from OPS_USERNAME / OPS_PASSWORD if no ops user
     exists yet (never overwrites an existing one — a password changed in the
     database wins over the env defaults).

Called from app/main.py on startup and from app/seed.py, so existing databases
migrate themselves with no manual step.
"""

import os

from dotenv import load_dotenv
from sqlalchemy import Engine, text
from sqlalchemy.orm import Session

from app.database import Base
from app.database import engine as default_engine
from app.models import Account, User, UserRole
from app.security import hash_password

load_dotenv()

OPS_USERNAME = os.environ.get("OPS_USERNAME", "ops")
OPS_PASSWORD = os.environ.get("OPS_PASSWORD", "ops123")

LEGACY_PASSWORD_COLUMN = "password_hash"


def _account_columns(db: Session) -> set[str]:
    rows = db.execute(text("PRAGMA table_info(accounts)")).all()
    return {row[1] for row in rows}


def _legacy_hashes(db: Session) -> dict[int, str]:
    """id -> password_hash from the pre-users schema, empty if already migrated."""
    if LEGACY_PASSWORD_COLUMN not in _account_columns(db):
        return {}
    rows = db.execute(text(f"SELECT id, {LEGACY_PASSWORD_COLUMN} FROM accounts")).all()
    return {row[0]: row[1] for row in rows if row[1]}


def _drop_legacy_column(db: Session) -> None:
    """SQLite 3.35+ can drop columns; older versions keep an unused orphan."""
    if LEGACY_PASSWORD_COLUMN not in _account_columns(db):
        return
    try:
        db.execute(text(f"ALTER TABLE accounts DROP COLUMN {LEGACY_PASSWORD_COLUMN}"))
        db.commit()
    except Exception as exc:  # pragma: no cover — depends on the SQLite build
        db.rollback()
        print(f"Could not drop legacy accounts.{LEGACY_PASSWORD_COLUMN} column: {exc}")


def ensure_users(engine: Engine = default_engine) -> None:
    """Create the users table, migrate legacy credentials, ensure an ops user."""
    Base.metadata.create_all(bind=engine)

    with Session(engine) as db:
        linked_account_ids = {
            row[0] for row in db.query(User.account_id).filter(User.account_id.isnot(None)).all()
        }
        accounts = db.query(Account).order_by(Account.id).all()
        pending = [a for a in accounts if a.id not in linked_account_ids]

        if pending:
            hashes = _legacy_hashes(db)
            orphans = []
            for account in pending:
                legacy_hash = hashes.get(account.id)
                if legacy_hash is None:
                    orphans.append(account.owner_name)
                    continue
                db.add(
                    User(
                        username=account.owner_name,
                        password_hash=legacy_hash,
                        role=UserRole.customer,
                        account_id=account.id,
                    )
                )
            db.commit()
            migrated = len(pending) - len(orphans)
            if migrated:
                print(f"Migrated {migrated} customer login(s) into the users table.")
            if orphans:
                print(
                    "No credentials found for account(s): "
                    f"{', '.join(orphans)} — Bank Operations must re-open them."
                )

        _drop_legacy_column(db)

        if db.query(User).filter(User.role == UserRole.ops).first() is None:
            db.add(
                User(
                    username=OPS_USERNAME,
                    password_hash=hash_password(OPS_PASSWORD),
                    role=UserRole.ops,
                )
            )
            db.commit()
            print(f"Created Bank Operations user '{OPS_USERNAME}'.")
