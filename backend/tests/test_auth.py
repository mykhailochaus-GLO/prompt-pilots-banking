"""Auth endpoint tests: one login path, both user types from the database."""

import pytest


@pytest.fixture(scope="module")
def customer(ops_client):
    resp = ops_client.post(
        "/api/accounts",
        json={"owner_name": "Login User", "password": "secret123", "initial_deposit": 5_000},
    )
    assert resp.status_code == 201
    return resp.json()


def test_customer_login_ok(client, customer):
    resp = client.post(
        "/api/auth/login",
        json={"username": "Login User", "password": "secret123"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["role"] == "customer"
    assert body["account"]["id"] == customer["id"]
    assert body["account"]["balance"] == 5_000
    assert "password" not in body["account"]
    assert "password_hash" not in body["account"]


def test_customer_login_wrong_password(client, customer):
    resp = client.post(
        "/api/auth/login",
        json={"username": "Login User", "password": "wrong"},
    )
    assert resp.status_code == 401


def test_customer_login_unknown_user(client):
    resp = client.post(
        "/api/auth/login",
        json={"username": "Nobody", "password": "whatever"},
    )
    assert resp.status_code == 401


def test_ops_login_ok(client):
    resp = client.post(
        "/api/auth/login",
        json={"username": "ops", "password": "ops123"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["role"] == "ops"
    assert body["account"] is None


def test_ops_login_wrong_password(client):
    resp = client.post(
        "/api/auth/login",
        json={"username": "ops", "password": "nope"},
    )
    assert resp.status_code == 401


@pytest.mark.parametrize("claimed_role", ["ops", "customer", "nonsense"])
def test_deprecated_role_field_is_ignored(client, customer, claimed_role):
    """Old clients may still send `role` — the DB record decides."""
    resp = client.post(
        "/api/auth/login",
        json={"role": claimed_role, "username": "Login User", "password": "secret123"},
    )
    assert resp.status_code == 200
    assert resp.json()["role"] == "customer"


def test_duplicate_owner_name_rejected(ops_client, customer):
    resp = ops_client.post(
        "/api/accounts",
        json={"owner_name": "Login User", "password": "other123"},
    )
    assert resp.status_code == 409
