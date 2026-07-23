"""Auth endpoint tests: customer and ops sign-in."""

import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="module")
def customer(client):
    resp = client.post(
        "/api/accounts",
        json={"owner_name": "Login User", "password": "secret123", "initial_deposit": 5_000},
    )
    assert resp.status_code == 201
    return resp.json()


def test_customer_login_ok(client, customer):
    resp = client.post(
        "/api/auth/login",
        json={"role": "customer", "username": "Login User", "password": "secret123"},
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
        json={"role": "customer", "username": "Login User", "password": "wrong"},
    )
    assert resp.status_code == 401


def test_customer_login_unknown_user(client):
    resp = client.post(
        "/api/auth/login",
        json={"role": "customer", "username": "Nobody", "password": "whatever"},
    )
    assert resp.status_code == 401


def test_ops_login_ok(client):
    resp = client.post(
        "/api/auth/login",
        json={"role": "ops", "username": "ops", "password": "ops123"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["role"] == "ops"
    assert body["account"] is None


def test_ops_login_wrong_password(client):
    resp = client.post(
        "/api/auth/login",
        json={"role": "ops", "username": "ops", "password": "nope"},
    )
    assert resp.status_code == 401


def test_duplicate_owner_name_rejected(client, customer):
    resp = client.post(
        "/api/accounts",
        json={"owner_name": "Login User", "password": "other123"},
    )
    assert resp.status_code == 409
