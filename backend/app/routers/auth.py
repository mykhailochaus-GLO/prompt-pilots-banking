"""Shared auth endpoints: sign-in, token refresh, current identity.

One login process for everybody: `POST /api/auth/login` looks the username up
in the `users` table (app/models.py) and the stored row decides the role —
customers are linked to their account, Bank Operations users are not. The first
ops user is created from OPS_USERNAME / OPS_PASSWORD by app/bootstrap.py.

Sign-in returns a short-lived JWT access token plus a refresh token. Every
other endpoint requires the access token (see app/deps.py); when it expires the
client trades the refresh token for a fresh pair at POST /api/auth/refresh.

Demo-grade: refresh is stateless and rotation is not tracked server-side, so
there is no revocation list — an issued refresh token stays valid until it
expires, even after a newer one has been handed out.
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import CurrentUser, get_current_user
from app.models import User
from app.schemas import (
    LoginRequest,
    LoginResponse,
    MeResponse,
    RefreshRequest,
    TokenPair,
)
from app.security import (
    ACCESS_TOKEN_EXPIRE_SECONDS,
    INVALID_TOKEN,
    create_access_token,
    create_refresh_token,
    decode_token,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["auth (shared)"])

INVALID = HTTPException(status_code=401, detail="Invalid name or password")


def _token_pair(user: User) -> TokenPair:
    args = (user.id, user.role.value, user.account_id, user.username)
    return TokenPair(
        access_token=create_access_token(*args),
        refresh_token=create_refresh_token(*args),
        expires_in=ACCESS_TOKEN_EXPIRE_SECONDS,
    )


@router.post("/login", response_model=LoginResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    """Sign in with username + password. The role comes from the user record —
    the deprecated `role` field in the request is ignored."""
    user = db.query(User).filter(User.username == payload.username).first()
    # Same 401 for an unknown user and a bad password — no account enumeration.
    if user is None or not verify_password(payload.password, user.password_hash):
        raise INVALID
    tokens = _token_pair(user)
    return LoginResponse(role=user.role.value, account=user.account, **tokens.model_dump())


@router.post("/refresh", response_model=TokenPair)
def refresh(payload: RefreshRequest, db: Session = Depends(get_db)):
    """Trade a valid refresh token for a rotated access + refresh pair."""
    claims = decode_token(payload.refresh_token, expected_type="refresh")
    user_id = claims.get("user_id")
    if not isinstance(user_id, int):
        raise INVALID_TOKEN
    # The user may have been removed since the token was issued.
    user = db.get(User, user_id)
    if user is None:
        raise INVALID_TOKEN
    return _token_pair(user)


@router.get("/me", response_model=MeResponse)
def me(user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)):
    """Who the current access token belongs to — used by the frontend to
    validate a stored token on boot."""
    record = db.get(User, user.user_id)
    if record is None:
        raise INVALID_TOKEN
    return MeResponse(
        user_id=record.id,
        role=record.role.value,
        name=record.username,
        account=record.account,
    )
