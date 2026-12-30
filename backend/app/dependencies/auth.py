from typing import Annotated

from fastapi import Depends, Header
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session, selectinload

from app.core.database import get_db
from app.core.errors import AppError, Forbidden
from app.core.security import decode_access_token
from app.models import User
from app.models.enums import UserRole

bearer = HTTPBearer(auto_error=False)

DB = Annotated[Session, Depends(get_db)]


def _user_from_token(db: Session, creds: HTTPAuthorizationCredentials | None) -> User | None:
    if creds is None:
        return None
    payload = decode_access_token(creds.credentials)
    if payload is None:
        raise AppError("Invalid or expired session, please sign in again", "invalid_token", 401)
    user = db.get(User, int(payload["sub"]), options=[selectinload(User.business_profile)])
    if user is None or not user.is_active:
        raise AppError("Account disabled or not found", "invalid_token", 401)
    return user


def optional_user(db: DB, creds: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]) -> User | None:
    return _user_from_token(db, creds)


def current_user(db: DB, creds: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]) -> User:
    user = _user_from_token(db, creds)
    if user is None:
        raise AppError("Authentication required", "not_authenticated", 401)
    return user


def staff_user(user: Annotated[User, Depends(current_user)]) -> User:
    if user.role not in (UserRole.admin, UserRole.staff):
        raise Forbidden("Administrator access required")
    return user


def admin_user(user: Annotated[User, Depends(current_user)]) -> User:
    if user.role != UserRole.admin:
        raise Forbidden("Only administrators can do this")
    return user


def cart_token(x_cart_token: Annotated[str | None, Header()] = None) -> str | None:
    return x_cart_token


OptionalUser = Annotated[User | None, Depends(optional_user)]
CurrentUser = Annotated[User, Depends(current_user)]
StaffUser = Annotated[User, Depends(staff_user)]
AdminUser = Annotated[User, Depends(admin_user)]
CartToken = Annotated[str | None, Depends(cart_token)]
