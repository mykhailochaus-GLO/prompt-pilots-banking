"""UC1 — Open an account and see the current balance.

Owned by the UC1 student. Implementation plan: docs/plans/UC1-open-account-balance.md
Replace each `raise HTTPException(501, ...)` with a real implementation.
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas import AccountCreate, AccountOut

router = APIRouter(prefix="/api/accounts", tags=["accounts (UC1)"])

NOT_IMPLEMENTED = HTTPException(status_code=501, detail="Not implemented — owned by UC1")


@router.post("", response_model=AccountOut, status_code=201)
def create_account(payload: AccountCreate, db: Session = Depends(get_db)):
    """Open a new account, optionally with an initial deposit."""
    raise NOT_IMPLEMENTED


@router.get("", response_model=list[AccountOut])
def list_accounts(db: Session = Depends(get_db)):
    """List all accounts."""
    raise NOT_IMPLEMENTED


@router.get("/{account_id}", response_model=AccountOut)
def get_account(account_id: int, db: Session = Depends(get_db)):
    """Get one account, including its current balance."""
    raise NOT_IMPLEMENTED
