"""Users table: account/user pairing, the ops bootstrap, and the legacy
credentials migration in app/bootstrap.py.
"""

import sqlite3
import tempfile
from pathlib import Path

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.bootstrap import OPS_PASSWORD, OPS_USERNAME, ensure_users
from app.database import SessionLocal
from app.models import Account, User, UserRole
from app.security import hash_password, verify_password


# ---------- Account + user are written together ----------

def test_opening_an_account_creates_one_linked_user(client, ops_client):
    created = ops_client.post(
        "/api/accounts",
        json={"owner_name": "Paired User", "password": "paired123", "initial_deposit": 700},
    )
    assert created.status_code == 201
    account_id = created.json()["id"]

    db = SessionLocal()
    try:
        users = db.query(User).filter(User.account_id == account_id).all()
        assert len(users) == 1
        assert users[0].username == "Paired User"
        assert users[0].role == UserRole.customer
    finally:
        db.close()

    # The new customer can sign in immediately.
    login = client.post(
        "/api/auth/login", json={"username": "Paired User", "password": "paired123"}
    )
    assert login.status_code == 200
    assert login.json()["account"]["id"] == account_id


def test_duplicate_owner_name_leaves_no_orphan_user(ops_client):
    ops_client.post(
        "/api/accounts", json={"owner_name": "Only Once", "password": "once1234"}
    )
    again = ops_client.post(
        "/api/accounts", json={"owner_name": "Only Once", "password": "twice123"}
    )
    assert again.status_code == 409

    db = SessionLocal()
    try:
        assert db.query(User).filter(User.username == "Only Once").count() == 1
        assert db.query(Account).filter(Account.owner_name == "Only Once").count() == 1
    finally:
        db.close()


def test_ops_user_exists_and_is_not_linked_to_an_account(client):
    db = SessionLocal()
    try:
        ops_users = db.query(User).filter(User.role == UserRole.ops).all()
        assert len(ops_users) == 1
        assert ops_users[0].username == OPS_USERNAME
        assert ops_users[0].account_id is None
        assert verify_password(OPS_PASSWORD, ops_users[0].password_hash)
    finally:
        db.close()


# ---------- ensure_users() on standalone databases ----------

@pytest.fixture
def temp_db_path():
    fd_path = Path(tempfile.mkdtemp()) / "bootstrap_test.db"
    yield fd_path
    for path in (fd_path, Path(str(fd_path) + "-wal"), Path(str(fd_path) + "-shm")):
        path.unlink(missing_ok=True)


def _engine_for(path: Path):
    return create_engine(f"sqlite:///{path}", connect_args={"check_same_thread": False})


def test_ensure_users_creates_ops_user_on_empty_db(temp_db_path):
    engine = _engine_for(temp_db_path)
    ensure_users(engine)
    with Session(engine) as db:
        ops = db.query(User).filter(User.role == UserRole.ops).one()
        assert ops.username == OPS_USERNAME
        assert verify_password(OPS_PASSWORD, ops.password_hash)
    engine.dispose()


def test_ensure_users_does_not_overwrite_an_existing_ops_user(temp_db_path):
    engine = _engine_for(temp_db_path)
    ensure_users(engine)
    with Session(engine) as db:
        ops = db.query(User).filter(User.role == UserRole.ops).one()
        ops.password_hash = hash_password("rotated-in-db")
        db.commit()

    ensure_users(engine)  # second boot must not reset it to the env password

    with Session(engine) as db:
        ops = db.query(User).filter(User.role == UserRole.ops).one()
        assert verify_password("rotated-in-db", ops.password_hash)
        assert not verify_password(OPS_PASSWORD, ops.password_hash)
    engine.dispose()


def test_ensure_users_migrates_legacy_account_passwords(temp_db_path):
    """A pre-users database (credentials on accounts.password_hash) must keep
    working: the hash moves to a user row and the old column is dropped."""
    legacy_hash = hash_password("legacy123")
    conn = sqlite3.connect(temp_db_path)
    conn.executescript(
        """
        CREATE TABLE accounts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            owner_name VARCHAR(120) NOT NULL UNIQUE,
            password_hash VARCHAR(128) NOT NULL,
            balance INTEGER NOT NULL DEFAULT 0,
            allowed_limit INTEGER NOT NULL DEFAULT 0,
            created_at DATETIME
        );
        """
    )
    conn.execute(
        "INSERT INTO accounts (owner_name, password_hash, balance, allowed_limit, created_at)"
        " VALUES (?, ?, ?, ?, datetime('now'))",
        ("Legacy Larry", legacy_hash, 4_200, 0),
    )
    conn.commit()
    conn.close()

    engine = _engine_for(temp_db_path)
    ensure_users(engine)

    with Session(engine) as db:
        user = db.query(User).filter(User.username == "Legacy Larry").one()
        assert user.role == UserRole.customer
        assert user.account_id is not None
        # The customer's old password still works.
        assert verify_password("legacy123", user.password_hash)
    engine.dispose()

    # The legacy column is gone from the physical schema.
    conn = sqlite3.connect(temp_db_path)
    columns = {row[1] for row in conn.execute("PRAGMA table_info(accounts)")}
    conn.close()
    assert "password_hash" not in columns


def test_ensure_users_is_idempotent(temp_db_path):
    engine = _engine_for(temp_db_path)
    ensure_users(engine)
    with Session(engine) as db:
        account = Account(owner_name="Second Pass", balance=0, allowed_limit=0)
        db.add(account)
        db.flush()
        db.add(
            User(
                username="Second Pass",
                password_hash=hash_password("second12"),
                role=UserRole.customer,
                account_id=account.id,
            )
        )
        db.commit()

    ensure_users(engine)
    ensure_users(engine)

    with Session(engine) as db:
        assert db.query(User).count() == 2  # ops + the one customer
    engine.dispose()
