"""Tests for UC4 ops endpoints.

Both endpoints are Bank Operations only, so tests use the authenticated
`ops_client` fixture from conftest.py.
"""

from unittest.mock import patch

import pytest

from app.schemas import AnalyzeResponse, SuspiciousActivityFlag


@pytest.fixture(scope="module")
def seeded_account(ops_client):
    """Ensure at least one account (with a deposit transaction) exists."""
    created = ops_client.post(
        "/api/accounts",
        json={
            "owner_name": "Ops Test Dana",
            "password": "dana1234",
            "initial_deposit": 50_00,
        },
    )
    assert created.status_code == 201, created.text
    return created.json()


def test_overview_requires_auth(client):
    """Overview rejects unauthenticated requests."""
    assert client.get("/api/ops/overview").status_code == 401


def test_overview_returns_accounts(ops_client, seeded_account):
    """Overview returns accounts from the database."""
    response = ops_client.get("/api/ops/overview")
    assert response.status_code == 200
    data = response.json()
    assert data["total_accounts"] >= 1
    assert data["total_balance"] >= 0
    assert len(data["accounts"]) >= 1


def test_overview_returns_correct_structure(ops_client, seeded_account):
    """Overview returns correct structure with accounts and transactions."""
    response = ops_client.get("/api/ops/overview")
    assert response.status_code == 200
    data = response.json()

    # Must have these fields
    assert "total_accounts" in data
    assert "total_balance" in data
    assert "accounts" in data
    assert isinstance(data["accounts"], list)

    # If there are accounts, check structure
    for acc_summary in data["accounts"]:
        assert "account" in acc_summary
        assert "owner_name" in acc_summary["account"]
        assert "balance" in acc_summary["account"]
        assert "recent_transactions" in acc_summary
        # recent_transactions should be a list (max 5)
        assert len(acc_summary["recent_transactions"]) <= 5
        # Check transaction structure
        for tx in acc_summary["recent_transactions"]:
            assert "id" in tx
            assert "type" in tx
            assert "amount" in tx


def test_account_history_requires_auth(client, seeded_account):
    """Account history rejects unauthenticated requests."""
    url = f"/api/ops/accounts/{seeded_account['id']}/history"
    assert client.get(url).status_code == 401


def test_account_history_unknown_account_404(ops_client):
    """Account history returns 404 for a nonexistent account."""
    assert ops_client.get("/api/ops/accounts/999999/history").status_code == 404


def test_account_history_returns_full_history(ops_client, seeded_account):
    """Account history returns the account and its transactions, oldest first."""
    response = ops_client.get(f"/api/ops/accounts/{seeded_account['id']}/history")
    assert response.status_code == 200
    data = response.json()

    assert data["account"]["id"] == seeded_account["id"]
    assert data["account"]["owner_name"] == seeded_account["owner_name"]
    assert isinstance(data["transactions"], list)
    # The fixture opens the account with an initial deposit.
    assert len(data["transactions"]) >= 1
    for tx in data["transactions"]:
        assert tx["account_id"] == seeded_account["id"]
        assert "id" in tx
        assert "type" in tx
        assert "amount" in tx
        assert "created_at" in tx
    timestamps = [tx["created_at"] for tx in data["transactions"]]
    assert timestamps == sorted(timestamps)


def test_analyze_no_key(ops_client, monkeypatch):
    """Analyze without API key returns 503."""
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)

    response = ops_client.post("/api/ops/analyze", json={"account_id": None})
    assert response.status_code == 503
    assert "not configured" in response.json()["detail"].lower()


def test_analyze_with_key_mocked(ops_client, seeded_account, monkeypatch):
    """Analyze with API key calls Claude client (mocked)."""
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key")

    canned_response = AnalyzeResponse(
        flags=[
            SuspiciousActivityFlag(
                account_id=1,
                transaction_ids=[1, 2, 3],
                severity="high",
                reason="Test flag",
            )
        ],
        summary="Test summary.",
    )

    with patch("app.routers.ops.claude_client.analyze_transactions") as mock:
        mock.return_value = canned_response
        response = ops_client.post("/api/ops/analyze", json={"account_id": None})
        assert response.status_code == 200
        data = response.json()
        assert len(data["flags"]) == 1
        assert data["flags"][0]["severity"] == "high"
        assert "test" in data["summary"].lower()
        # Verify the mock was called with serialized transactions
        assert mock.called
        call_args = mock.call_args[0][0]
        assert isinstance(call_args, list)
        if call_args:
            assert "id" in call_args[0]
            assert "account_id" in call_args[0]
            assert "type" in call_args[0]
            assert "amount" in call_args[0]
            assert "created_at" in call_args[0]


def test_analyze_empty_when_no_flags(ops_client, monkeypatch):
    """Analyze returns empty flags list if nothing suspicious."""
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key")

    canned_response = AnalyzeResponse(flags=[], summary="All clean.")

    with patch("app.routers.ops.claude_client.analyze_transactions") as mock:
        mock.return_value = canned_response
        response = ops_client.post("/api/ops/analyze", json={"account_id": None})
        assert response.status_code == 200
        data = response.json()
        assert data["flags"] == []
        assert "clean" in data["summary"].lower()
