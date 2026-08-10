"""UC4 — Bank ops analyst: real-time overview + Claude-powered analysis.

Owned by the UC4 student. Implementation plan: docs/plans/UC4-ops-dashboard.md
The Claude API integration lives in app/services/claude_client.py.

Auth (shared infrastructure — keep this dependency when filling in the
bodies): both endpoints are Bank Operations only, enforced by `require_ops`.
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import CurrentUser, require_ops
from app.models import Account, Transaction
from app.schemas import (
    AnalyzeRequest,
    AnalyzeResponse,
    OpsAccountHistory,
    OpsAccountSummary,
    OpsOverview,
)
from app.services import claude_client

router = APIRouter(prefix="/api/ops", tags=["ops (UC4)"])


@router.get("/overview", response_model=OpsOverview)
def overview(
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(require_ops),
):
    """Real-time view of all accounts with their recent activity."""
    accounts = db.query(Account).order_by(Account.id).all()

    total_accounts = len(accounts)
    total_balance = sum(a.balance for a in accounts)

    summaries = []
    for account in accounts:
        recent_txs = (
            db.query(Transaction)
            .filter(Transaction.account_id == account.id)
            .order_by(desc(Transaction.created_at))
            .limit(5)
            .all()
        )
        summaries.append(OpsAccountSummary(account=account, recent_transactions=recent_txs))

    return OpsOverview(
        total_accounts=total_accounts,
        total_balance=total_balance,
        accounts=summaries,
    )


@router.get("/accounts/{account_id}/history", response_model=OpsAccountHistory)
def account_history(
    account_id: int,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(require_ops),
):
    """Drill-down for one account: full transaction history, oldest first."""
    account = db.get(Account, account_id)
    if account is None:
        raise HTTPException(status_code=404, detail=f"Account {account_id} not found")

    transactions = (
        db.query(Transaction)
        .filter(Transaction.account_id == account_id)
        .order_by(Transaction.created_at, Transaction.id)
        .all()
    )

    return OpsAccountHistory(account=account, transactions=transactions)


@router.post("/analyze", response_model=AnalyzeResponse)
def analyze(
    payload: AnalyzeRequest,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(require_ops),
):
    """Run Claude-powered suspicious-activity analysis over recent
    transactions and return structured flags."""
    if not claude_client.is_configured():
        raise HTTPException(status_code=503, detail="ANTHROPIC_API_KEY is not configured")

    # Query transactions, filtered by account_id if provided
    query = db.query(Transaction).order_by(desc(Transaction.created_at)).limit(200)
    if payload.account_id:
        query = query.filter(Transaction.account_id == payload.account_id)

    txs = query.all()

    # Serialize to compact dicts
    tx_dicts = [
        {
            "id": tx.id,
            "account_id": tx.account_id,
            "type": tx.type.value,
            "amount": tx.amount,
            "created_at": tx.created_at.isoformat(),
        }
        for tx in txs
    ]

    try:
        return claude_client.analyze_transactions(tx_dicts)
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Claude API error: {e!s}") from e
