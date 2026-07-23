"""Password hashing and JWT helpers (shared infrastructure).

Passwords: demo-grade salted SHA-256 — good enough for a capstone, no extra
dependencies. Stored format: "<salt>$<hexdigest>".

Tokens: HS256 JWTs signed with JWT_SECRET from backend/.env. Sign-in returns a
short-lived access token plus a longer-lived refresh token; both carry the
caller's identity (role + account_id) and a `type` claim that keeps the two
kinds from being used interchangeably.
"""

import hashlib
import os
import secrets
from datetime import datetime, timedelta, timezone

import jwt
from dotenv import load_dotenv
from fastapi import HTTPException

load_dotenv()

# Fallback is long enough for HS256; still replace it via backend/.env.
JWT_SECRET = os.environ.get("JWT_SECRET", "dev-only-insecure-jwt-secret-change-me")
JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.environ.get("ACCESS_TOKEN_EXPIRE_MINUTES", "15"))
REFRESH_TOKEN_EXPIRE_DAYS = int(os.environ.get("REFRESH_TOKEN_EXPIRE_DAYS", "7"))

ACCESS_TOKEN_EXPIRE_SECONDS = ACCESS_TOKEN_EXPIRE_MINUTES * 60

INVALID_TOKEN = HTTPException(
    status_code=401,
    detail="Invalid or expired token",
    headers={"WWW-Authenticate": "Bearer"},
)


# ---------- Passwords ----------

def hash_password(password: str) -> str:
    salt = secrets.token_hex(8)
    digest = hashlib.sha256((salt + password).encode()).hexdigest()
    return f"{salt}${digest}"


def verify_password(password: str, stored: str) -> bool:
    try:
        salt, digest = stored.split("$", 1)
    except ValueError:
        return False
    candidate = hashlib.sha256((salt + password).encode()).hexdigest()
    return secrets.compare_digest(candidate, digest)


# ---------- JWT ----------

def _create_token(
    *,
    user_id: int,
    role: str,
    account_id: int | None,
    name: str,
    token_type: str,
    expires_delta: timedelta,
) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        # The users.id row this token was issued for.
        "sub": str(user_id),
        "user_id": user_id,
        "role": role,
        "account_id": account_id,
        "name": name,
        "type": token_type,
        "iat": now,
        "exp": now + expires_delta,
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def create_access_token(
    user_id: int,
    role: str,
    account_id: int | None,
    name: str,
    expires_delta: timedelta | None = None,
) -> str:
    """Short-lived token sent as `Authorization: Bearer <token>` on every call."""
    return _create_token(
        user_id=user_id,
        role=role,
        account_id=account_id,
        name=name,
        token_type="access",
        expires_delta=expires_delta or timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES),
    )


def create_refresh_token(
    user_id: int,
    role: str,
    account_id: int | None,
    name: str,
    expires_delta: timedelta | None = None,
) -> str:
    """Long-lived token, only accepted by POST /api/auth/refresh."""
    return _create_token(
        user_id=user_id,
        role=role,
        account_id=account_id,
        name=name,
        token_type="refresh",
        expires_delta=expires_delta or timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS),
    )


def decode_token(token: str, expected_type: str) -> dict:
    """Decode and validate a token, raising 401 if anything is off.

    `expected_type` ("access" or "refresh") is what stops a refresh token from
    being replayed as an access token and vice versa.
    """
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.PyJWTError:
        raise INVALID_TOKEN
    if payload.get("type") != expected_type:
        raise INVALID_TOKEN
    if payload.get("role") not in ("customer", "ops"):
        raise INVALID_TOKEN
    return payload
