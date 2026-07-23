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
from sqlalchemy import update
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import CurrentUser, get_current_user, require_account_access
from app.models import Account, Transaction, TransactionType
from app.schemas import (
    AccountOut,
    AmountRequest,
    TransactionOut,
    TransactionPage,
    TransferCreate,
    TransferResult,
)

router = APIRouter(prefix="/api", tags=["transactions (UC2 / UC3)"])

NOT_IMPLEMENTED_UC2 = HTTPException(status_code=501, detail="Not implemented — owned by UC2")


# ---------- UC2: money movement ----------

@router.post("/accounts/{account_id}/deposit", response_model=AccountOut)
def deposit(
    account_id: int,
    payload: AmountRequest,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(require_account_access),
):
    """Deposit money into an account. Records a `deposit` transaction."""
    account = db.query(Account).filter(Account.id == account_id).first()
    if not account:
        raise HTTPException(status_code=404, detail="Account not found")

    account.balance += payload.amount

    transaction = Transaction(
        account_id=account_id,
        type=TransactionType.deposit,
        amount=payload.amount,
    )
    db.add(transaction)

    db.commit()
    db.refresh(account)
    return account


@router.post("/accounts/{account_id}/withdraw", response_model=AccountOut)
def withdraw(
    account_id: int,
    payload: AmountRequest,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(require_account_access),
):
    """Withdraw money. Must never take the balance below allowed_limit,
    even under concurrent requests. Records a `withdrawal` transaction."""
    result = db.execute(
        update(Account)
        .where(
            Account.id == account_id,
            Account.balance - payload.amount >= Account.allowed_limit,
        )
        .values(balance=Account.balance - payload.amount)
    )

    if result.rowcount == 1:
        transaction = Transaction(
            account_id=account_id,
            type=TransactionType.withdrawal,
            amount=payload.amount,
        )
        db.add(transaction)
        db.commit()

        account = db.query(Account).filter(Account.id == account_id).first()
        db.refresh(account)
        return account
    else:
        db.rollback()

        account = db.query(Account).filter(Account.id == account_id).first()
        if not account:
            raise HTTPException(status_code=404, detail="Account not found")
        else:
            raise HTTPException(status_code=409, detail="Insufficient funds")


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

    if payload.from_account_id == payload.to_account_id:
        raise HTTPException(
            status_code=400,
            detail="Cannot transfer to the same account"
        )

    to_account = db.query(Account).filter(Account.id == payload.to_account_id).first()
    if not to_account:
        raise HTTPException(status_code=404, detail="Destination account not found")

    result = db.execute(
        update(Account)
        .where(
            Account.id == payload.from_account_id,
            Account.balance - payload.amount >= Account.allowed_limit,
        )
        .values(balance=Account.balance - payload.amount)
    )

    if result.rowcount != 1:
        db.rollback()

        from_account = db.query(Account).filter(Account.id == payload.from_account_id).first()
        if not from_account:
            raise HTTPException(status_code=404, detail="Source account not found")
        else:
            raise HTTPException(status_code=409, detail="Insufficient funds")

    result = db.execute(
        update(Account)
        .where(Account.id == payload.to_account_id)
        .values(balance=Account.balance + payload.amount)
    )

    transfer_out = Transaction(
        account_id=payload.from_account_id,
        type=TransactionType.transfer_out,
        amount=payload.amount,
        counterparty_account_id=payload.to_account_id,
    )
    transfer_in = Transaction(
        account_id=payload.to_account_id,
        type=TransactionType.transfer_in,
        amount=payload.amount,
        counterparty_account_id=payload.from_account_id,
    )
    db.add(transfer_out)
    db.add(transfer_in)

    db.commit()

    from_account = db.query(Account).filter(Account.id == payload.from_account_id).first()
    to_account = db.query(Account).filter(Account.id == payload.to_account_id).first()

    return TransferResult(from_account=from_account, to_account=to_account)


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
    account = db.get(Account, account_id)
    if account is None:
        raise HTTPException(status_code=404, detail="Account not found")

    query = db.query(Transaction).filter(Transaction.account_id == account_id)
    total = query.count()
    items = (
        query.order_by(Transaction.created_at.desc(), Transaction.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )

    # Resolve counterparty owner names in one query so the UI can label
    # transfers by name instead of by raw account id.
    counterparty_ids = {t.counterparty_account_id for t in items} - {None}
    names: dict[int, str] = (
        dict(
            db.query(Account.id, Account.owner_name)
            .filter(Account.id.in_(counterparty_ids))
            .all()
        )
        if counterparty_ids
        else {}
    )

    out = []
    for tx in items:
        item = TransactionOut.model_validate(tx)
        item.counterparty_name = names.get(tx.counterparty_account_id)
        out.append(item)

    return TransactionPage(items=out, total=total)
