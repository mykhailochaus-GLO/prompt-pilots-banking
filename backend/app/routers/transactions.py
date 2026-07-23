"""UC2 — Deposit, withdraw, transfer.  UC3 — Transaction history.

UC2 endpoints are owned by the UC2 student (plan: docs/plans/UC2-money-movement.md).
UC3 endpoint is owned by the UC3 student (plan: docs/plans/UC3-transaction-history.md).

UC2 hard requirement: two concurrent withdrawals must never both succeed if
only one can be covered — see the concurrency note in app/database.py.
"""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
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
def deposit(account_id: int, payload: AmountRequest, db: Session = Depends(get_db)):
    """Deposit money into an account. Records a `deposit` transaction."""
    raise NOT_IMPLEMENTED_UC2


@router.post("/accounts/{account_id}/withdraw", response_model=AccountOut)
def withdraw(account_id: int, payload: AmountRequest, db: Session = Depends(get_db)):
    """Withdraw money. Must never take the balance below allowed_limit,
    even under concurrent requests. Records a `withdrawal` transaction."""
    raise NOT_IMPLEMENTED_UC2


@router.post("/transfers", response_model=TransferResult)
def transfer(payload: TransferCreate, db: Session = Depends(get_db)):
    """Transfer money between two accounts atomically. Records a
    `transfer_out` on the source and a `transfer_in` on the destination."""
    raise NOT_IMPLEMENTED_UC2


# ---------- UC3: transaction history ----------

@router.get("/accounts/{account_id}/transactions", response_model=TransactionPage)
def list_transactions(
    account_id: int,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    """Full transaction history for an account, newest first, paginated."""
    raise NOT_IMPLEMENTED_UC3
