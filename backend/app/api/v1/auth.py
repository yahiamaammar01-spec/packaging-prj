from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Request
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import func, select

from app.core.errors import AppError, Conflict
from app.core.rate_limit import auth_rate_limit
from app.core.security import create_access_token, hash_password, verify_password
from app.dependencies.auth import DB, CurrentUser
from app.models import BusinessProfile, User
from app.models.enums import AccountType
from app.schemas.user import AuthOut, ChangePasswordIn, LoginIn, ProfileUpdateIn, RegisterIn, TokenOut, UserOut
from app.services.audit import audit

router = APIRouter(prefix="/auth", tags=["Auth"])


def _auth_payload(user: User) -> dict:
    token, exp = create_access_token(user.id, user.role.value)
    return {"access_token": token, "token_type": "bearer", "expires_in": exp, "user": user}


@router.post("/register", response_model=AuthOut, status_code=201, dependencies=[Depends(auth_rate_limit)])
def register(data: RegisterIn, db: DB, request: Request):
    email = str(data.email).lower()
    if db.scalar(select(User.id).where(func.lower(User.email) == email)):
        raise Conflict("An account already exists with this email", "email_taken")
    if data.account_type == AccountType.business and data.business is None:
        raise AppError("Company information is required for a business account", "business_required", 422)
    user = User(email=email, password_hash=hash_password(data.password), full_name=data.full_name, phone=data.phone,
                account_type=data.account_type, preferred_language=data.preferred_language)
    if data.account_type == AccountType.business and data.business:
        user.business_profile = BusinessProfile(**data.business.model_dump(mode="json"))  # status=pending, approved by an admin
    db.add(user)
    db.flush()
    audit(db, user, "register", "user", user.id, {"account_type": data.account_type.value}, request)
    db.commit()
    return _auth_payload(user)


def _login(db, email: str, password: str, request: Request) -> User:
    user = db.scalar(select(User).where(func.lower(User.email) == email.lower()))
    if user is None or not verify_password(password, user.password_hash):
        raise AppError("Incorrect email or password", "invalid_credentials", 401)
    if not user.is_active:
        raise AppError("This account is disabled", "account_disabled", 403)
    user.last_login_at = datetime.now(UTC)
    audit(db, user, "login", "user", user.id, None, request)
    db.commit()
    return user


@router.post("/login", response_model=AuthOut, dependencies=[Depends(auth_rate_limit)])
def login(data: LoginIn, db: DB, request: Request):
    return _auth_payload(_login(db, str(data.email), data.password, request))


@router.post("/token", response_model=TokenOut, dependencies=[Depends(auth_rate_limit)], include_in_schema=True,
             summary="OAuth2 form login (used by the Swagger 'Authorize' button)")
def token(db: DB, request: Request, form: OAuth2PasswordRequestForm = Depends()):
    user = _login(db, form.username, form.password, request)
    t, exp = create_access_token(user.id, user.role.value)
    return {"access_token": t, "token_type": "bearer", "expires_in": exp}


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser):
    return user


@router.patch("/me", response_model=UserOut)
def update_me(data: ProfileUpdateIn, user: CurrentUser, db: DB):
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(user, k, v)
    db.commit()
    return user


@router.post("/change-password", status_code=204, dependencies=[Depends(auth_rate_limit)])
def change_password(data: ChangePasswordIn, user: CurrentUser, db: DB, request: Request):
    if not verify_password(data.current_password, user.password_hash):
        raise AppError("Current password is incorrect", "invalid_credentials", 400)
    user.password_hash = hash_password(data.new_password)
    audit(db, user, "change_password", "user", user.id, None, request)
    db.commit()
