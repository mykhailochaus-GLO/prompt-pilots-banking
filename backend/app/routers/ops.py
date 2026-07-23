"""UC4 — Bank ops analyst: real-time overview + Claude-powered analysis.

Owned by the UC4 student. Implementation plan: docs/plans/UC4-ops-dashboard.md
The Claude API integration lives in app/services/claude_client.py.

Auth (shared infrastructure — keep this dependency when filling in the
bodies): both endpoints are Bank Operations only, enforced by `require_ops`.
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import CurrentUser, require_ops
from app.schemas import AnalyzeRequest, AnalyzeResponse, OpsOverview

router = APIRouter(prefix="/api/ops", tags=["ops (UC4)"])

NOT_IMPLEMENTED = HTTPException(status_code=501, detail="Not implemented — owned by UC4")


@router.get("/overview", response_model=OpsOverview)
def overview(
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(require_ops),
):
    """Real-time view of all accounts with their recent activity."""
    raise NOT_IMPLEMENTED


@router.post("/analyze", response_model=AnalyzeResponse)
def analyze(
    payload: AnalyzeRequest,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(require_ops),
):
    """Run Claude-powered suspicious-activity analysis over recent
    transactions and return structured flags."""
    raise NOT_IMPLEMENTED
