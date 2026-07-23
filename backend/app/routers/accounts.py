"""UC1 — Open an account and see the current balance.

Implemented per docs/plans/UC1-open-account-balance.md.
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Account, Transaction, TransactionType
from app.schemas import AccountCreate, AccountOut
from app.security import hash_password

router = APIRouter(prefix="/api/accounts", tags=["accounts (UC1)"])


@router.post("", response_model=AccountOut, status_code=201)
def create_account(payload: AccountCreate, db: Session = Depends(get_db)):
    """Open a new account (done by Bank Operations), optionally with an
    initial deposit. The owner name must be unique — customers sign in
    with owner_name + password."""
    account = Account(
        owner_name=payload.owner_name,
        password_hash=hash_password(payload.password),
        balance=payload.initial_deposit,
        allowed_limit=payload.allowed_limit,
    )
    db.add(account)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="An account with this owner name already exists")
    if payload.initial_deposit > 0:
        db.add(
            Transaction(
                account_id=account.id,
                type=TransactionType.deposit,
                amount=payload.initial_deposit,
            )
        )
    db.commit()
    db.refresh(account)
    return account


@router.get("", response_model=list[AccountOut])
def list_accounts(db: Session = Depends(get_db)):
    """List all accounts."""
    return db.query(Account).order_by(Account.id).all()


@router.get("/{account_id}", response_model=AccountOut)
def get_account(account_id: int, db: Session = Depends(get_db)):
    """Get one account, including its current balance."""
    account = db.get(Account, account_id)
    if account is None:
        raise HTTPException(status_code=404, detail="Account not found")
    return account
