"""SQLAlchemy models — the shared database schema for all use cases.

Money is stored as integer cents to avoid floating point errors.
Do NOT change existing columns without coordinating with the other
use-case owners; adding new columns/tables is fine.
"""

import enum
from datetime import datetime, timezone

from sqlalchemy import DateTime, Enum, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class TransactionType(str, enum.Enum):
    deposit = "deposit"
    withdrawal = "withdrawal"
    transfer_in = "transfer_in"
    transfer_out = "transfer_out"


class Account(Base):
    __tablename__ = "accounts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    # Unique: customers sign in with owner_name + password.
    owner_name: Mapped[str] = mapped_column(String(120), nullable=False, unique=True)
    # Salted hash (see app/security.py) — never exposed via the API.
    password_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    # Balance in integer cents.
    balance: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    # Lowest balance the account is allowed to reach (0 = no overdraft).
    allowed_limit: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    transactions: Mapped[list["Transaction"]] = relationship(
        back_populates="account",
        foreign_keys="Transaction.account_id",
        order_by="Transaction.created_at.desc()",
    )


class Transaction(Base):
    __tablename__ = "transactions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    account_id: Mapped[int] = mapped_column(ForeignKey("accounts.id"), nullable=False, index=True)
    type: Mapped[TransactionType] = mapped_column(Enum(TransactionType), nullable=False)
    # Amount in integer cents, always positive; `type` carries the direction.
    amount: Mapped[int] = mapped_column(Integer, nullable=False)
    # The other account involved in a transfer (null for deposits/withdrawals).
    counterparty_account_id: Mapped[int | None] = mapped_column(
        ForeignKey("accounts.id"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, index=True
    )

    account: Mapped[Account] = relationship(
        back_populates="transactions", foreign_keys=[account_id]
    )
