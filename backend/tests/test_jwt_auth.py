"""JWT authentication and authorization tests.

Covers token issuance at sign-in, rejection of missing/invalid/expired tokens,
access-vs-refresh token separation, the refresh endpoint, and the role +
account-ownership rules enforced by app/deps.py.
"""

from datetime import timedelta

import jwt
import pytest

from app.security import (
    JWT_ALGORITHM,
    JWT_SECRET,
    create_access_token,
    create_refresh_token,
)


@pytest.fixture(scope="module")
def alice(make_customer):
    return make_customer("JWT Alice", "alice123", 20_000)


@pytest.fixture(scope="module")
def bob(make_customer):
    return make_customer("JWT Bob", "bob12345", 10_000)


# ---------- Token issuance ----------

def test_login_returns_token_pair_for_customer(client, alice):
    account, _headers, tokens = alice
    assert tokens["token_type"] == "bearer"
    assert tokens["expires_in"] > 0
    access = jwt.decode(tokens["access_token"], JWT_SECRET, algorithms=[JWT_ALGORITHM])
    assert access["role"] == "customer"
    assert access["account_id"] == account["id"]
    assert access["type"] == "access"
    refresh = jwt.decode(tokens["refresh_token"], JWT_SECRET, algorithms=[JWT_ALGORITHM])
    assert refresh["type"] == "refresh"


def test_login_returns_token_pair_for_ops(ops_tokens):
    assert ops_tokens["account"] is None
    access = jwt.decode(ops_tokens["access_token"], JWT_SECRET, algorithms=[JWT_ALGORITHM])
    assert access["role"] == "ops"
    assert access["account_id"] is None


def test_me_returns_identity(client, alice):
    account, headers, _ = alice
    resp = client.get("/api/auth/me", headers=headers)
    assert resp.status_code == 200
    body = resp.json()
    assert body["role"] == "customer"
    assert body["account"]["id"] == account["id"]


def test_me_for_ops_has_no_account(client, ops_headers):
    resp = client.get("/api/auth/me", headers=ops_headers)
    assert resp.status_code == 200
    body = resp.json()
    assert body["role"] == "ops"
    assert body["name"] == "ops"
    assert body["account"] is None
    assert isinstance(body["user_id"], int)


# ---------- Rejected tokens ----------

@pytest.mark.parametrize(
    "headers",
    [
        None,
        {"Authorization": "Bearer"},
        {"Authorization": "Bearer not-a-jwt"},
        {"Authorization": "Basic ops:ops123"},
    ],
)
def test_missing_or_malformed_token_is_401(client, headers):
    resp = client.get("/api/accounts", headers=headers)
    assert resp.status_code == 401


def test_token_signed_with_wrong_secret_is_401(client):
    forged = jwt.encode(
        {"sub": "ops", "role": "ops", "account_id": None, "name": "ops", "type": "access"},
        "not-the-real-secret",
        algorithm=JWT_ALGORITHM,
    )
    resp = client.get("/api/accounts", headers={"Authorization": f"Bearer {forged}"})
    assert resp.status_code == 401


def test_expired_access_token_is_401(client):
    expired = create_access_token(1, "ops", None, "ops", expires_delta=timedelta(seconds=-1))
    resp = client.get("/api/accounts", headers={"Authorization": f"Bearer {expired}"})
    assert resp.status_code == 401


def test_refresh_token_is_not_accepted_as_access_token(client, alice):
    _account, _headers, tokens = alice
    resp = client.get(
        "/api/auth/me", headers={"Authorization": f"Bearer {tokens['refresh_token']}"}
    )
    assert resp.status_code == 401


def test_access_token_is_not_accepted_at_refresh(client, alice):
    _account, _headers, tokens = alice
    resp = client.post("/api/auth/refresh", json={"refresh_token": tokens["access_token"]})
    assert resp.status_code == 401


def test_expired_refresh_token_is_401(client):
    expired = create_refresh_token(1, "ops", None, "ops", expires_delta=timedelta(seconds=-1))
    resp = client.post("/api/auth/refresh", json={"refresh_token": expired})
    assert resp.status_code == 401


def test_refresh_for_deleted_user_is_401(client):
    orphan = create_refresh_token(999_999, "customer", 999_999, "Ghost")
    resp = client.post("/api/auth/refresh", json={"refresh_token": orphan})
    assert resp.status_code == 401


def test_access_token_for_deleted_user_cannot_read_identity(client):
    """The token itself is well-formed, but /auth/me re-checks the user row."""
    ghost = create_access_token(999_999, "customer", 999_999, "Ghost")
    resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {ghost}"})
    assert resp.status_code == 401


# ---------- Refresh ----------

def test_refresh_returns_working_rotated_pair(client, alice):
    account, _headers, tokens = alice
    resp = client.post("/api/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert resp.status_code == 200
    fresh = resp.json()
    assert fresh["token_type"] == "bearer"
    assert fresh["refresh_token"]

    # The new access token works...
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {fresh['access_token']}"})
    assert me.status_code == 200
    assert me.json()["account"]["id"] == account["id"]
    # ...and so does the rotated refresh token.
    again = client.post("/api/auth/refresh", json={"refresh_token": fresh["refresh_token"]})
    assert again.status_code == 200


def test_ops_refresh_keeps_ops_role(client, ops_tokens):
    resp = client.post("/api/auth/refresh", json={"refresh_token": ops_tokens["refresh_token"]})
    assert resp.status_code == 200
    me = client.get(
        "/api/auth/me", headers={"Authorization": f"Bearer {resp.json()['access_token']}"}
    )
    assert me.json()["role"] == "ops"


# ---------- Role scoping ----------

def test_customer_cannot_list_or_open_accounts(client, alice):
    _account, headers, _ = alice
    assert client.get("/api/accounts", headers=headers).status_code == 403
    created = client.post(
        "/api/accounts",
        json={"owner_name": "Sneaky", "password": "sneak123"},
        headers=headers,
    )
    assert created.status_code == 403


def test_customer_can_read_own_account_only(client, alice, bob):
    alice_account, alice_headers, _ = alice
    bob_account, _bob_headers, _ = bob
    own = client.get(f"/api/accounts/{alice_account['id']}", headers=alice_headers)
    assert own.status_code == 200
    assert own.json()["id"] == alice_account["id"]

    other = client.get(f"/api/accounts/{bob_account['id']}", headers=alice_headers)
    assert other.status_code == 403


def test_customer_cannot_move_money_on_another_account(client, alice, bob):
    _alice_account, alice_headers, _ = alice
    bob_account, _bob_headers, _ = bob
    deposit = client.post(
        f"/api/accounts/{bob_account['id']}/deposit", json={"amount": 100}, headers=alice_headers
    )
    assert deposit.status_code == 403
    history = client.get(
        f"/api/accounts/{bob_account['id']}/transactions", headers=alice_headers
    )
    assert history.status_code == 403


def test_customer_cannot_transfer_from_another_account(client, alice, bob):
    alice_account, alice_headers, _ = alice
    bob_account, _bob_headers, _ = bob
    resp = client.post(
        "/api/transfers",
        json={
            "from_account_id": bob_account["id"],
            "to_account_id": alice_account["id"],
            "amount": 100,
        },
        headers=alice_headers,
    )
    assert resp.status_code == 403


def test_customer_cannot_reach_ops_endpoints(client, alice):
    _account, headers, _ = alice
    assert client.get("/api/ops/overview", headers=headers).status_code == 403
    assert client.post("/api/ops/analyze", json={}, headers=headers).status_code == 403


def test_ops_passes_every_auth_check(ops_client, bob):
    bob_account, _headers, _ = bob
    assert ops_client.get("/api/accounts").status_code == 200
    assert ops_client.get(f"/api/accounts/{bob_account['id']}").status_code == 200
    # UC4 is implemented, so ops overview answers 200 for ops users.
    assert ops_client.get("/api/ops/overview").status_code == 200
    # Unimplemented stubs answer 501 — that is the auth layer letting them through.
    assert ops_client.get("/api/ops/overview").status_code == 501
    # UC3 is implemented, so ops reads any account's history for real.
    assert ops_client.get(f"/api/accounts/{bob_account['id']}/transactions").status_code == 200


# ---------- Public endpoints ----------

def test_health_and_login_need_no_token(client):
    assert client.get("/api/health").status_code == 200
    resp = client.post(
        "/api/auth/login", json={"role": "ops", "username": "ops", "password": "ops123"}
    )
    assert resp.status_code == 200
