"""UC2 — Deposit, withdraw, transfer.  UC3 — Transaction history.

UC2 endpoints are owned by the UC2 student (plan: docs/plans/UC2-money-movement.md).
UC3 endpoint is owned by the UC3 student (plan: docs/plans/UC3-transaction-history.md).

UC2 hard requirement: two concurrent withdrawals must never both succeed if
only one can be covered — see the concurrency note in app/database.py.

Auth (shared infrastructure — keep these dependencies when filling in the
bodies): every endpoint here requires a valid access token, and
`require_account_access` already guarantees the caller owns `account_id` (or is
ops), so handlers do not need to re-check ownership for path-scoped routes.
"""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import CurrentUser, get_current_user, require_account_access
from app.schemas import (
    AccountOut,
    AmountRequest,
    TransactionPage,
    TransferCreate,
    TransferResult,
)

router = APIRouter(prefix="/api", tags=["transactions (UC2 / UC3)"])

NOT_IMPLEMENTED_UC2 = HTTPException(status_code=501, detail="Not implemented — owned by UC2")
NOT_IMPLEMENTED_UC3 = HTTPException(status_code=501, detail="Not implemented — owned by UC3")


# ---------- UC2: money movement ----------

@router.post("/accounts/{account_id}/deposit", response_model=AccountOut)
def deposit(
    account_id: int,
    payload: AmountRequest,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(require_account_access),
):
    """Deposit money into an account. Records a `deposit` transaction."""
    raise NOT_IMPLEMENTED_UC2


@router.post("/accounts/{account_id}/withdraw", response_model=AccountOut)
def withdraw(
    account_id: int,
    payload: AmountRequest,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(require_account_access),
):
    """Withdraw money. Must never take the balance below allowed_limit,
    even under concurrent requests. Records a `withdrawal` transaction."""
    raise NOT_IMPLEMENTED_UC2


@router.post("/transfers", response_model=TransferResult)
def transfer(
    payload: TransferCreate,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    """Transfer money between two accounts atomically. Records a
    `transfer_out` on the source and a `transfer_in` on the destination."""
    # The source account comes from the body, so ownership is checked here
    # rather than by a path-param dependency (shared auth rule — keep it).
    if not user.can_access(payload.from_account_id):
        raise HTTPException(status_code=403, detail="You may only transfer from your own account")
    raise NOT_IMPLEMENTED_UC2


# ---------- UC3: transaction history ----------

@router.get("/accounts/{account_id}/transactions", response_model=TransactionPage)
def list_transactions(
    account_id: int,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(require_account_access),
):
    """Full transaction history for an account, newest first, paginated."""
    raise NOT_IMPLEMENTED_UC3
