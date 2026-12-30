from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, EmailStr, Field

from app.models.enums import QuotationFileKind, QuotationStatus
from app.schemas.common import DecOut, MoneyOut, ORMModel


class QuotationFileOut(ORMModel):
    id: int
    kind: QuotationFileKind
    original_name: str
    content_type: str
    size_bytes: int
    created_at: datetime


class QuotationItemIn(BaseModel):
    description: str = Field(min_length=2, max_length=500)
    product_id: int | None = None
    quantity: int = Field(ge=1)
    unit_price: Decimal = Field(ge=0)


class QuotationItemOut(ORMModel):
    id: int
    description: str
    product_id: int | None
    quantity: int
    unit_price: MoneyOut
    line_total: MoneyOut


class QuotationHistoryOut(ORMModel):
    from_status: str | None
    to_status: str
    note: str | None
    created_at: datetime


class QuotationPublicOut(ORMModel):
    id: int
    reference: str
    status: QuotationStatus
    contact_name: str
    email: str
    phone: str
    company_name: str | None
    delivery_location: str | None
    product_type: str
    material: str | None
    width: DecOut | None
    height: DecOut | None
    length: DecOut | None
    thickness: DecOut | None
    dimension_unit: str
    color: str | None
    quantity: int
    printing_required: bool
    printing_colors: int | None
    printing_details: str | None
    instructions: str | None
    desired_date: date | None
    offer_subtotal: MoneyOut | None
    offer_shipping_fee: MoneyOut | None
    offer_total: MoneyOut | None
    lead_time_days: int | None
    valid_until: date | None
    offer_message: str | None
    sent_at: datetime | None
    responded_at: datetime | None
    converted_order_id: int | None
    created_at: datetime
    items: list[QuotationItemOut]
    files: list[QuotationFileOut]
    history: list[QuotationHistoryOut]


class QuotationSubmittedOut(BaseModel):
    reference: str
    access_token: str
    status: QuotationStatus


class QuotationAdminOut(QuotationPublicOut):
    user_id: int | None
    internal_notes: str | None
    customer_response_note: str | None
    related_product_id: int | None
    updated_at: datetime


class QuotationListOut(ORMModel):
    id: int
    reference: str
    status: QuotationStatus
    contact_name: str
    email: str
    company_name: str | None
    product_type: str
    quantity: int
    offer_total: MoneyOut | None
    valid_until: date | None
    created_at: datetime
    file_count: int = 0


class QuotationAdminUpdate(BaseModel):
    contact_name: str | None = None
    phone: str | None = None
    company_name: str | None = None
    delivery_location: str | None = None
    product_type: str | None = None
    material: str | None = None
    width: Decimal | None = Field(default=None, ge=0)
    height: Decimal | None = Field(default=None, ge=0)
    length: Decimal | None = Field(default=None, ge=0)
    thickness: Decimal | None = Field(default=None, ge=0)
    color: str | None = None
    quantity: int | None = Field(default=None, ge=1)
    printing_required: bool | None = None
    printing_colors: int | None = Field(default=None, ge=0, le=12)
    printing_details: str | None = None
    instructions: str | None = None
    internal_notes: str | None = None


class QuotationOfferIn(BaseModel):
    items: list[QuotationItemIn] = Field(min_length=1)
    shipping_fee: Decimal = Field(default=Decimal(0), ge=0)
    lead_time_days: int = Field(ge=0, le=365)
    valid_until: date
    offer_message: str | None = None


class QuotationStatusIn(BaseModel):
    status: QuotationStatus
    note: str | None = None


class QuotationResponseIn(BaseModel):
    note: str | None = Field(default=None, max_length=2000)


class QuotationLookupIn(BaseModel):
    reference: str
    email: EmailStr
