"""Shared auth endpoint: customer and Bank Operations sign-in.

- Customers sign in with their account's owner_name + password.
- Bank Operations sign in with the ops credentials from backend/.env
  (OPS_USERNAME / OPS_PASSWORD, defaults ops / ops123).

Demo-grade: the endpoint validates credentials and returns the identity;
there are no tokens or sessions, and the rest of the API stays open.
"""

import os
import secrets

from dotenv import load_dotenv
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Account
from app.schemas import LoginRequest, LoginResponse
from app.security import verify_password

load_dotenv()

OPS_USERNAME = os.environ.get("OPS_USERNAME", "ops")
OPS_PASSWORD = os.environ.get("OPS_PASSWORD", "ops123")

router = APIRouter(prefix="/api/auth", tags=["auth (shared)"])

INVALID = HTTPException(status_code=401, detail="Invalid name or password")


@router.post("/login", response_model=LoginResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    if payload.role == "ops":
        if secrets.compare_digest(payload.username, OPS_USERNAME) and secrets.compare_digest(
            payload.password, OPS_PASSWORD
        ):
            return LoginResponse(role="ops")
        raise INVALID

    if payload.role == "customer":
        account = (
            db.query(Account).filter(Account.owner_name == payload.username).first()
        )
        if account is None or not verify_password(payload.password, account.password_hash):
            raise INVALID
        return LoginResponse(role="customer", account=account)

    raise HTTPException(status_code=422, detail='role must be "customer" or "ops"')
