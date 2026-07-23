"""Test setup: throwaway database + authenticated clients.

The DATABASE_URL override at the top runs before any test module imports
`app.*`, so app.database picks it up and the dev database (backend/bank.db) is
never touched by tests.

Since every endpoint now requires a JWT (see app/deps.py), tests use the
`ops_client` / `customer_client` fixtures below instead of a bare TestClient.
"""

import os
import tempfile

import pytest

_fd, _path = tempfile.mkstemp(prefix="bank_test_", suffix=".db")
os.close(_fd)
os.environ["DATABASE_URL"] = f"sqlite:///{_path}"


@pytest.fixture(scope="module")
def client():
    """Unauthenticated client — for login, health, and 401 checks."""
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="module")
def ops_tokens(client):
    resp = client.post(
        "/api/auth/login",
        json={"username": "ops", "password": "ops123"},
    )
    assert resp.status_code == 200, resp.text
    return resp.json()


@pytest.fixture(scope="module")
def ops_token(ops_tokens):
    return ops_tokens["access_token"]


@pytest.fixture(scope="module")
def ops_headers(ops_token):
    return {"Authorization": f"Bearer {ops_token}"}


@pytest.fixture(scope="module")
def ops_client(ops_headers):
    """TestClient that sends Bank Operations credentials on every request."""
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app, headers=ops_headers) as c:
        yield c


@pytest.fixture(scope="module")
def make_customer(ops_client):
    """Factory: open an account as ops, then sign in as that customer.

    Returns (account, headers) so tests can act as a specific customer.
    """

    def _make(owner_name: str, password: str = "pass1234", initial_deposit: int = 0):
        created = ops_client.post(
            "/api/accounts",
            json={
                "owner_name": owner_name,
                "password": password,
                "initial_deposit": initial_deposit,
            },
        )
        assert created.status_code == 201, created.text
        account = created.json()
        login = ops_client.post(
            "/api/auth/login",
            json={"username": owner_name, "password": password},
        )
        assert login.status_code == 200, login.text
        tokens = login.json()
        headers = {"Authorization": f"Bearer {tokens['access_token']}"}
        return account, headers, tokens

    return _make
