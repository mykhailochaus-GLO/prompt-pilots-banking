"""Scaffolding smoke tests: the app boots, health works, stubs return 501.

Students: keep these passing, and add your own use-case tests in new files.
"""

import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_health(client):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


def test_openapi_lists_all_endpoints(client):
    paths = client.get("/openapi.json").json()["paths"]
    expected = [
        "/api/accounts",
        "/api/accounts/{account_id}",
        "/api/accounts/{account_id}/deposit",
        "/api/accounts/{account_id}/withdraw",
        "/api/transfers",
        "/api/accounts/{account_id}/transactions",
        "/api/ops/overview",
        "/api/ops/analyze",
        "/api/health",
    ]
    for path in expected:
        assert path in paths, f"missing endpoint in OpenAPI spec: {path}"


@pytest.mark.parametrize(
    "method,path,body",
    [
        ("post", "/api/accounts", {"owner_name": "Smoke Test", "password": "test1234"}),
        ("get", "/api/accounts", None),
        ("get", "/api/accounts/1", None),
        ("post", "/api/accounts/1/deposit", {"amount": 100}),
        ("post", "/api/accounts/1/withdraw", {"amount": 100}),
        ("post", "/api/transfers", {"from_account_id": 1, "to_account_id": 2, "amount": 100}),
        ("get", "/api/accounts/1/transactions", None),
        ("get", "/api/ops/overview", None),
        ("post", "/api/ops/analyze", {}),
    ],
)
def test_stubs_return_501_until_implemented(client, method, path, body):
    resp = getattr(client, method)(path, json=body) if body is not None else getattr(client, method)(path)
    # 501 while stubbed; once a student implements the endpoint this becomes
    # a 2xx/404 — that's expected, they should then update/replace this test.
    assert resp.status_code in (501, 200, 201, 404), resp.text
