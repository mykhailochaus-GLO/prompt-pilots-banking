"""Tests for UC4 ops endpoints."""

from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.database import get_db
from app.main import app
from app.models import Account, Transaction, TransactionType
from app.schemas import AnalyzeResponse, SuspiciousActivityFlag


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_overview_returns_accounts(client):
    """Overview returns accounts from the database."""
    response = client.get("/api/ops/overview")
    assert response.status_code == 200
    data = response.json()
    # Should have the seeded accounts (3) plus any created in auth tests (3)
    assert data["total_accounts"] >= 1
    assert data["total_balance"] >= 0
    assert len(data["accounts"]) >= 1


def test_overview_returns_correct_structure(client):
    """Overview returns correct structure with accounts and transactions."""
    response = client.get("/api/ops/overview")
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


def test_analyze_no_key(client, monkeypatch):
    """Analyze without API key returns 503."""
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)

    response = client.post("/api/ops/analyze", json={"account_id": None})
    assert response.status_code == 503
    assert "not configured" in response.json()["detail"].lower()


def test_analyze_with_key_mocked(client, monkeypatch):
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
        response = client.post("/api/ops/analyze", json={"account_id": None})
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


def test_analyze_empty_when_no_flags(client, monkeypatch):
    """Analyze returns empty flags list if nothing suspicious."""
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key")

    canned_response = AnalyzeResponse(flags=[], summary="All clean.")

    with patch("app.routers.ops.claude_client.analyze_transactions") as mock:
        mock.return_value = canned_response
        response = client.post("/api/ops/analyze", json={"account_id": None})
        assert response.status_code == 200
        data = response.json()
        assert data["flags"] == []
        assert "clean" in data["summary"].lower()
