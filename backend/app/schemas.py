"""Pydantic schemas — the frozen API contract for all use cases.

These request/response models are shared between all four use cases and are
reflected in the OpenAPI spec at /openapi.json. Extend them if needed, but do
not rename fields or change types without coordinating with the team.

All monetary amounts are integer cents.
"""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models import TransactionType


# ---------- Accounts (UC1) ----------

class AccountCreate(BaseModel):
    owner_name: str = Field(min_length=1, max_length=120)
    # Customer sign-in password (stored hashed, never returned).
    password: str = Field(min_length=4, max_length=128)
    # Optional opening deposit in cents.
    initial_deposit: int = Field(default=0, ge=0)
    # Lowest balance allowed (0 = no overdraft). Negative = overdraft limit.
    allowed_limit: int = Field(default=0, le=0)


class AccountOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    owner_name: str
    balance: int
    allowed_limit: int
    created_at: datetime


# ---------- Auth (shared) ----------

class LoginRequest(BaseModel):
    username: str = Field(min_length=1, description="owner_name for customers; ops username for ops")
    password: str = Field(min_length=1)
    # Deprecated: the role now comes from the user record, so this is ignored.
    # Kept optional so older clients keep working.
    role: str | None = Field(default=None, deprecated=True, description="ignored")


class LoginResponse(BaseModel):
    role: str
    # Present only for customers.
    account: AccountOut | None = None
    # JWTs — send the access token as `Authorization: Bearer <token>` on every
    # other API call; use the refresh token at POST /api/auth/refresh.
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int = Field(description="Access token lifetime in seconds")


class RefreshRequest(BaseModel):
    refresh_token: str


class TokenPair(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int = Field(description="Access token lifetime in seconds")


class MeResponse(BaseModel):
    user_id: int
    role: str
    name: str
    # Present only for customers.
    account: AccountOut | None = None


# ---------- Money movement (UC2) ----------

class AmountRequest(BaseModel):
    """Body for deposit and withdrawal endpoints."""

    amount: int = Field(gt=0, description="Amount in integer cents, must be positive")


class TransferCreate(BaseModel):
    from_account_id: int = Field(gt=0, description="Source account ID, must be positive")
    to_account_id: int = Field(gt=0, description="Destination account ID, must be positive")
    amount: int = Field(gt=0, description="Amount in integer cents, must be positive")


class TransferResult(BaseModel):
    from_account: AccountOut
    to_account: AccountOut


# ---------- Transactions (UC2 writes, UC3 reads) ----------

class TransactionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    account_id: int
    type: TransactionType
    amount: int
    counterparty_account_id: int | None
    # Owner name of the counterparty account, resolved server-side so clients
    # can label transfers without reading accounts they may not access.
    # Optional (defaults to None) — endpoints that serialize plain ORM rows
    # simply leave it unset.
    counterparty_name: str | None = None
    created_at: datetime


class TransactionPage(BaseModel):
    items: list[TransactionOut]
    total: int


# ---------- Ops dashboard (UC4) ----------

class OpsAccountSummary(BaseModel):
    account: AccountOut
    recent_transactions: list[TransactionOut]


class OpsOverview(BaseModel):
    total_accounts: int
    total_balance: int
    accounts: list[OpsAccountSummary]


class OpsAccountHistory(BaseModel):
    """Full drill-down for one account: every transaction, oldest first."""

    account: AccountOut
    transactions: list[TransactionOut]


class SuspiciousActivityFlag(BaseModel):
    account_id: int
    transaction_ids: list[int]
    severity: str = Field(description="one of: low, medium, high")
    reason: str


class AnalyzeRequest(BaseModel):
    # Optionally restrict analysis to one account; None = analyze everything.
    account_id: int | None = None


class AnalyzeResponse(BaseModel):
    flags: list[SuspiciousActivityFlag]
    summary: str
