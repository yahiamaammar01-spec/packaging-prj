from datetime import datetime

from pydantic import BaseModel, EmailStr, Field

from app.models.enums import ImportMode, ImportStatus, MovementReason
from app.schemas.common import MoneyOut, ORMModel


class StockAdjustIn(BaseModel):
    product_id: int
    variant_id: int | None = None
    change: int | None = Field(default=None, description="Relative change (+/-)")
    set_to: int | None = Field(default=None, ge=0, description="Absolute new quantity")
    reason: MovementReason = MovementReason.manual
    note: str | None = Field(default=None, max_length=500)


class MovementOut(ORMModel):
    id: int
    product_id: int
    variant_id: int | None
    change: int
    balance_after: int
    reason: MovementReason
    reference: str | None
    note: str | None
    user_id: int | None
    created_at: datetime


class InventoryRowOut(BaseModel):
    product_id: int
    sku: str
    name: str
    stock_quantity: int
    reserved: int
    available: int
    low_stock_threshold: int | None
    is_low_stock: bool
    track_stock: bool
    status: str


class ImportJobOut(ORMModel):
    id: int
    filename: str
    mode: ImportMode
    status: ImportStatus
    options: dict | None
    column_mapping: dict | None
    rows: list | None
    summary: dict | None
    report: dict | None
    created_at: datetime
    applied_at: datetime | None


class ImportJobListOut(ORMModel):
    id: int
    filename: str
    mode: ImportMode
    status: ImportStatus
    summary: dict | None
    created_at: datetime
    applied_at: datetime | None


class ImportApplyIn(BaseModel):
    mode: ImportMode | None = None
    confirm: bool = False
    row_numbers: list[int] | None = None  # optional subset


class AuditOut(ORMModel):
    id: int
    user_id: int | None
    action: str
    entity: str
    entity_id: str | None
    details: dict | None
    ip_address: str | None
    created_at: datetime


class ContactIn(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=40)
    company_name: str | None = Field(default=None, max_length=200)
    subject: str = Field(min_length=2, max_length=200)
    message: str = Field(min_length=5, max_length=5000)


class ContactOut(ContactIn, ORMModel):
    id: int
    is_read: bool
    created_at: datetime


class DashboardOut(BaseModel):
    revenue_total: MoneyOut
    revenue_30d: MoneyOut
    orders_total: int
    orders_pending: int
    products_total: int
    products_active: int
    customers_total: int
    business_customers: int
    business_pending: int
    quotations_pending: int
    low_stock_count: int
    low_stock: list[dict]
    recent_orders: list[dict]
    sales_by_day: list[dict]
    orders_by_status: dict
    top_products: list[dict]
    currency: str
