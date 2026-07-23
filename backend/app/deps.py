"""Auth dependencies (shared infrastructure — used by every router).

Every endpoint except /api/health and /api/auth/* requires a valid access
token. On top of authentication there are two scoping rules:

  - `require_ops`            — Bank Operations only (403 for customers)
  - `require_account_access` — customers may only touch their own account;
                               ops may touch any. Binds the `account_id` path
                               parameter, so it works on any
                               /api/accounts/{account_id}/... route.

401 = missing/invalid/expired token.  403 = valid token, wrong role or
somebody else's account.
"""

from dataclasses import dataclass

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.security import INVALID_TOKEN, decode_token

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass
class CurrentUser:
    """The identity carried by an access token (a `users` row, see models.py)."""

    user_id: int
    role: str
    account_id: int | None
    name: str

    @property
    def is_ops(self) -> bool:
        return self.role == "ops"

    def can_access(self, account_id: int) -> bool:
        """Ops can access every account; a customer only their own."""
        return self.is_ops or self.account_id == account_id


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> CurrentUser:
    """Authenticate the caller from the Authorization: Bearer header."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise INVALID_TOKEN
    payload = decode_token(credentials.credentials, expected_type="access")
    account_id = payload.get("account_id")
    user_id = payload.get("user_id")
    if not isinstance(user_id, int):
        raise INVALID_TOKEN
    if payload["role"] == "customer" and not isinstance(account_id, int):
        raise INVALID_TOKEN
    return CurrentUser(
        user_id=user_id,
        role=payload["role"],
        account_id=account_id if isinstance(account_id, int) else None,
        name=str(payload.get("name", "")),
    )


def require_ops(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
    """Bank Operations only."""
    if not user.is_ops:
        raise HTTPException(status_code=403, detail="Bank Operations access required")
    return user


def require_account_access(
    account_id: int,
    user: CurrentUser = Depends(get_current_user),
) -> CurrentUser:
    """Ops, or the customer who owns `account_id` (taken from the path)."""
    if not user.can_access(account_id):
        raise HTTPException(status_code=403, detail="You may only access your own account")
    return user
