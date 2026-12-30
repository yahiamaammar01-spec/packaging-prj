from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, EmailStr, Field, model_validator

from app.models.enums import OrderStatus, PaymentMethod, PaymentStatus
from app.schemas.common import DecOut, MoneyOut, ORMModel


# ---------- Shipping ----------
class ShippingMethodIn(BaseModel):
    code: str = Field(min_length=2, max_length=40, pattern=r"^[a-z0-9_-]+$")
    name: str = Field(min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=300)
    fee: Decimal = Field(default=Decimal(0), ge=0)
    free_above: Decimal | None = Field(default=None, ge=0)
    estimated_days_min: int | None = Field(default=None, ge=0)
    estimated_days_max: int | None = Field(default=None, ge=0)
    sort_order: int = 0
    is_active: bool = True


class ShippingMethodUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    fee: Decimal | None = Field(default=None, ge=0)
    free_above: Decimal | None = Field(default=None, ge=0)
    estimated_days_min: int | None = None
    estimated_days_max: int | None = None
    sort_order: int | None = None
    is_active: bool | None = None


class ShippingMethodOut(ORMModel):
    id: int
    code: str
    name: str
    description: str | None
    fee: MoneyOut
    free_above: MoneyOut | None
    estimated_days_min: int | None
    estimated_days_max: int | None
    sort_order: int
    is_active: bool


# ---------- Customer pricing ----------
class CustomerPricingIn(BaseModel):
    user_id: int
    product_id: int
    unit_price: Decimal | None = Field(default=None, ge=0)
    discount_percent: Decimal | None = Field(default=None, gt=0, lt=100)
    min_quantity: int = Field(default=1, ge=1)
    valid_from: date | None = None
    valid_until: date | None = None
    notes: str | None = Field(default=None, max_length=300)
    is_active: bool = True

    @model_validator(mode="after")
    def _one(self):
        if (self.unit_price is None) == (self.discount_percent is None):
            raise ValueError("Provide either unit_price or discount_percent")
        return self


class CustomerPricingUpdate(BaseModel):
    unit_price: Decimal | None = Field(default=None, ge=0)
    discount_percent: Decimal | None = Field(default=None, gt=0, lt=100)
    min_quantity: int | None = Field(default=None, ge=1)
    valid_from: date | None = None
    valid_until: date | None = None
    notes: str | None = None
    is_active: bool | None = None


class ProductMini(ORMModel):
    id: int
    sku: str
    name: str
    slug: str


class CustomerPricingOut(ORMModel):
    id: int
    user_id: int
    product_id: int
    product: ProductMini
    unit_price: MoneyOut | None
    discount_percent: DecOut | None
    min_quantity: int
    valid_from: date | None
    valid_until: date | None
    notes: str | None
    is_active: bool


# ---------- Cart ----------
class CartItemIn(BaseModel):
    product_id: int
    variant_id: int | None = None
    unit_id: int | None = None
    quantity: int = Field(ge=1, le=10_000_000)


class CartItemUpdate(BaseModel):
    quantity: int = Field(ge=1, le=10_000_000)
    unit_id: int | None = None


class CartLineOut(BaseModel):
    id: int
    product_id: int
    product_name: str
    product_slug: str
    sku: str
    image_url: str | None
    variant_id: int | None
    variant_name: str | None
    unit_id: int | None
    unit_label: str
    units_per: int
    quantity: int
    base_quantity: int
    moq: int
    unit_price: MoneyOut
    reference_unit_price: MoneyOut
    line_total: MoneyOut
    savings: MoneyOut
    pricing_source: str
    next_tier: dict | None = None
    error: str | None = None


class CartTotalsOut(BaseModel):
    subtotal: MoneyOut
    savings: MoneyOut
    shipping_fee: MoneyOut | None
    tax_rate: DecOut
    tax_total: MoneyOut
    prices_include_tax: bool
    total: MoneyOut
    currency: str


class CartOut(BaseModel):
    token: str
    items: list[CartLineOut]
    item_count: int
    totals: CartTotalsOut
    valid: bool


# ---------- Orders ----------
class CheckoutIn(BaseModel):
    customer_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    phone: str = Field(min_length=6, max_length=40)
    company_name: str | None = Field(default=None, max_length=200)
    tax_id: str | None = Field(default=None, max_length=60)
    address_id: int | None = None
    address_line1: str | None = Field(default=None, max_length=255)
    address_line2: str | None = Field(default=None, max_length=255)
    city: str | None = Field(default=None, max_length=100)
    governorate: str | None = Field(default=None, max_length=100)
    postal_code: str | None = Field(default=None, max_length=20)
    notes: str | None = Field(default=None, max_length=2000)
    shipping_method_id: int
    payment_method: PaymentMethod = PaymentMethod.cash_on_delivery
    save_address: bool = False


class OrderItemOut(ORMModel):
    id: int
    product_id: int | None
    sku: str | None
    product_name: str
    variant_name: str | None
    unit_label: str
    units_per: int
    quantity: int
    base_quantity: int
    unit_price: MoneyOut
    reference_unit_price: MoneyOut | None
    line_total: MoneyOut
    pricing_source: str


class OrderHistoryOut(ORMModel):
    from_status: str | None
    to_status: str
    note: str | None
    created_at: datetime


class OrderOut(ORMModel):
    id: int
    reference: str
    status: OrderStatus
    customer_name: str
    email: str
    phone: str
    company_name: str | None
    tax_id: str | None
    address_line1: str
    address_line2: str | None
    city: str
    governorate: str | None
    postal_code: str | None
    country: str
    notes: str | None
    shipping_method_name: str | None
    currency: str
    subtotal: MoneyOut
    discount_total: MoneyOut
    shipping_fee: MoneyOut
    tax_rate: DecOut
    tax_total: MoneyOut
    prices_include_tax: bool
    total: MoneyOut
    payment_method: PaymentMethod
    payment_status: PaymentStatus
    quotation_id: int | None
    created_at: datetime
    items: list[OrderItemOut]
    history: list[OrderHistoryOut]


class OrderAdminOut(OrderOut):
    user_id: int | None
    internal_notes: str | None
    price_group: str
    updated_at: datetime


class OrderListOut(ORMModel):
    id: int
    reference: str
    status: OrderStatus
    customer_name: str
    email: str
    phone: str
    company_name: str | None
    city: str
    total: MoneyOut
    currency: str
    payment_status: PaymentStatus
    created_at: datetime
    item_count: int = 0


class OrderStatusIn(BaseModel):
    status: OrderStatus
    note: str | None = Field(default=None, max_length=500)


class OrderAdminUpdate(BaseModel):
    customer_name: str | None = None
    phone: str | None = None
    company_name: str | None = None
    tax_id: str | None = None
    address_line1: str | None = None
    address_line2: str | None = None
    city: str | None = None
    governorate: str | None = None
    postal_code: str | None = None
    internal_notes: str | None = None
    payment_status: PaymentStatus | None = None


class OrderTrackOut(BaseModel):
    reference: str
    status: OrderStatus
    created_at: datetime
    total: MoneyOut
    currency: str
    history: list[OrderHistoryOut]
