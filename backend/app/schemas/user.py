from datetime import datetime

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.models.enums import AccountType, BusinessStatus, PriceGroup, UserRole
from app.schemas.common import ORMModel


def _password_rules(v: str) -> str:
    if len(v) < 8 or v.isdigit() or v.isalpha():
        raise ValueError("Password must be at least 8 characters and mix letters and digits")
    return v


class BusinessProfileIn(BaseModel):
    company_name: str = Field(min_length=2, max_length=200)
    contact_person: str | None = Field(default=None, max_length=160)
    business_phone: str | None = Field(default=None, max_length=40)
    business_email: EmailStr | None = None
    tax_id: str | None = Field(default=None, max_length=60)
    activity: str | None = Field(default=None, max_length=160)
    address: str | None = None
    city: str | None = Field(default=None, max_length=100)


class BusinessProfileOut(ORMModel):
    id: int
    company_name: str
    contact_person: str | None
    business_phone: str | None
    business_email: str | None
    tax_id: str | None
    activity: str | None
    address: str | None
    city: str | None
    status: BusinessStatus
    price_group: PriceGroup
    reviewed_at: datetime | None
    created_at: datetime


class BusinessProfileAdminOut(BusinessProfileOut):
    user_id: int
    admin_notes: str | None


class BusinessReviewIn(BaseModel):
    status: BusinessStatus
    price_group: PriceGroup = PriceGroup.wholesale
    admin_notes: str | None = None


class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(max_length=128)
    full_name: str = Field(min_length=2, max_length=160)
    phone: str | None = Field(default=None, max_length=40)
    account_type: AccountType = AccountType.individual
    preferred_language: str = Field(default="fr", pattern="^(fr|ar|en)$")
    business: BusinessProfileIn | None = None

    _pw = field_validator("password")(_password_rules)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int


class UserOut(ORMModel):
    id: int
    email: str
    full_name: str
    phone: str | None
    role: UserRole
    account_type: AccountType
    preferred_language: str
    is_active: bool
    created_at: datetime
    business_profile: BusinessProfileOut | None = None
    price_group: PriceGroup


class AuthOut(TokenOut):
    user: UserOut


class ProfileUpdateIn(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    phone: str | None = Field(default=None, max_length=40)
    preferred_language: str | None = Field(default=None, pattern="^(fr|ar|en)$")


class ChangePasswordIn(BaseModel):
    current_password: str
    new_password: str = Field(max_length=128)

    _pw = field_validator("new_password")(_password_rules)


class AddressIn(BaseModel):
    label: str | None = Field(default=None, max_length=60)
    full_name: str = Field(min_length=2, max_length=160)
    phone: str = Field(min_length=6, max_length=40)
    company_name: str | None = Field(default=None, max_length=200)
    line1: str = Field(min_length=3, max_length=255)
    line2: str | None = Field(default=None, max_length=255)
    city: str = Field(min_length=2, max_length=100)
    governorate: str | None = Field(default=None, max_length=100)
    postal_code: str | None = Field(default=None, max_length=20)
    country: str = Field(default="TN", min_length=2, max_length=2)
    is_default: bool = False


class AddressOut(AddressIn, ORMModel):
    id: int


class CustomerAdminOut(UserOut):
    last_login_at: datetime | None
    order_count: int = 0
    total_spent: float = 0


class CustomerAdminUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    phone: str | None = Field(default=None, max_length=40)
    email: EmailStr | None = None
    is_active: bool | None = None
    account_type: AccountType | None = None
    role: UserRole | None = None
    preferred_language: str | None = Field(default=None, pattern="^(fr|ar|en)$")


class StaffCreateIn(BaseModel):
    email: EmailStr
    password: str = Field(max_length=128)
    full_name: str = Field(min_length=2, max_length=160)
    phone: str | None = None
    role: UserRole = UserRole.customer
    account_type: AccountType = AccountType.individual

    _pw = field_validator("password")(_password_rules)
