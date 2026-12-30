from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, Field, model_validator

from app.models.enums import AttributeType, ProductStatus, TierGroup
from app.schemas.common import DecOut, MoneyOut, ORMModel

PriceIn = Decimal  # validated with ge=0 below
SLUG = r"^[a-z0-9]+(?:-[a-z0-9]+)*$"


class Lenient(BaseModel):
    """Admin input where nothing is mandatory: blank text becomes null, and a null/blank value for a field
    that has a default (MOQ, units, flags…) falls back to that default instead of being rejected."""

    @model_validator(mode="before")
    @classmethod
    def _blank_to_default(cls, data):
        if not isinstance(data, dict):
            return data
        out = {}
        for k, v in data.items():
            if isinstance(v, str):
                v = v.strip() or None
            field = cls.model_fields.get(k)
            if v is None and field is not None and field.default is not None and not field.is_required():
                continue  # use the field default
            out[k] = v
        return out

# ---------- Categories ----------
class CategoryBase(Lenient):
    name: str | None = Field(default=None, max_length=160)
    slug: str | None = Field(default=None, max_length=180)
    parent_id: int | None = None
    description: str | None = None
    icon: str | None = Field(default=None, max_length=60)
    image_url: str | None = Field(default=None, max_length=500)
    sort_order: int = 0
    is_active: bool = True
    seo_title: str | None = Field(default=None, max_length=200)
    seo_description: str | None = Field(default=None, max_length=320)


class CategoryCreate(CategoryBase):
    pass


class CategoryUpdate(Lenient):
    name: str | None = Field(default=None, max_length=160)
    slug: str | None = Field(default=None, max_length=180)
    parent_id: int | None = None
    description: str | None = None
    icon: str | None = None
    image_url: str | None = None
    sort_order: int | None = None
    is_active: bool | None = None
    seo_title: str | None = None
    seo_description: str | None = None


class CategoryOut(ORMModel):
    id: int
    name: str
    slug: str
    parent_id: int | None
    description: str | None
    icon: str | None
    image_url: str | None
    sort_order: int
    is_active: bool
    seo_title: str | None
    seo_description: str | None
    product_count: int = 0
    children: list["CategoryOut"] = []


# ---------- Attributes ----------
class AttributeIn(Lenient):
    code: str | None = Field(default=None, max_length=80)
    name: str | None = Field(default=None, max_length=160)
    data_type: AttributeType = AttributeType.text
    unit: str | None = Field(default=None, max_length=20)
    options: list[str] | None = None
    is_filterable: bool = False
    sort_order: int = 0


class AttributeUpdate(Lenient):
    name: str | None = None
    data_type: AttributeType | None = None
    unit: str | None = None
    options: list[str] | None = None
    is_filterable: bool | None = None
    sort_order: int | None = None


class AttributeOut(ORMModel):
    id: int
    code: str
    name: str
    data_type: AttributeType
    unit: str | None
    options: list[str] | None
    is_filterable: bool
    sort_order: int


class AttributeValueIn(BaseModel):
    attribute_id: int
    value: str = Field(min_length=1, max_length=500)


class AttributeValueOut(ORMModel):
    id: int
    attribute_id: int
    value: str
    attribute: AttributeOut


# ---------- Images ----------
class ImageOut(ORMModel):
    id: int
    url: str
    alt_text: str | None
    sort_order: int
    is_primary: bool


class ImageUpdate(BaseModel):
    alt_text: str | None = Field(default=None, max_length=220)
    is_primary: bool | None = None
    sort_order: int | None = None


class ImageOrderIn(BaseModel):
    image_ids: list[int]


class ImageUrlIn(BaseModel):
    url: str = Field(max_length=500, pattern=r"^(https?://|/media/)")
    alt_text: str | None = None


# ---------- Variants ----------
class VariantIn(Lenient):
    sku: str | None = Field(default=None, max_length=80)
    name: str | None = Field(default=None, max_length=160)
    options: dict[str, str] = {}
    retail_price: Decimal | None = Field(default=None, ge=0)
    wholesale_price: Decimal | None = Field(default=None, ge=0)
    stock_quantity: int = Field(default=0, ge=0)
    sort_order: int = 0
    is_active: bool = True


class VariantUpdate(Lenient):
    sku: str | None = None
    name: str | None = None
    options: dict[str, str] | None = None
    retail_price: Decimal | None = Field(default=None, ge=0)
    wholesale_price: Decimal | None = Field(default=None, ge=0)
    stock_quantity: int | None = Field(default=None, ge=0)
    sort_order: int | None = None
    is_active: bool | None = None


class VariantOut(ORMModel):
    id: int
    sku: str
    name: str
    options: dict
    retail_price: MoneyOut | None
    wholesale_price: MoneyOut | None = None
    stock_quantity: int
    sort_order: int
    is_active: bool


class VariantPublicOut(ORMModel):
    id: int
    sku: str
    name: str
    options: dict
    retail_price: MoneyOut | None
    stock_quantity: int
    is_active: bool


# ---------- Pricing tiers ----------
class TierIn(BaseModel):
    price_group: TierGroup = TierGroup.all
    min_quantity: int = Field(ge=1)
    max_quantity: int | None = Field(default=None, ge=1)
    unit_price: Decimal = Field(ge=0)

    @model_validator(mode="after")
    def _range(self):
        if self.max_quantity is not None and self.max_quantity < self.min_quantity:
            raise ValueError("max_quantity must be >= min_quantity")
        return self


class TierOut(ORMModel):
    id: int
    price_group: TierGroup
    min_quantity: int
    max_quantity: int | None
    unit_price: MoneyOut


# ---------- Units ----------
class UnitIn(Lenient):
    code: str | None = Field(default=None, max_length=30)
    label: str | None = Field(default=None, max_length=60)
    units_per: int = Field(default=1, ge=1)
    is_default: bool = False
    is_active: bool = True


class UnitUpdate(Lenient):
    label: str | None = None
    units_per: int | None = Field(default=None, ge=1)
    is_default: bool | None = None
    is_active: bool | None = None


class UnitOut(ORMModel):
    id: int
    code: str
    label: str
    units_per: int
    is_default: bool
    is_active: bool


# ---------- Products ----------
class ProductBase(Lenient):
    name: str | None = Field(default=None, max_length=220)
    sku: str | None = Field(default=None, max_length=80)
    slug: str | None = Field(default=None, max_length=240)
    internal_ref: str | None = Field(default=None, max_length=80)
    short_description: str | None = Field(default=None, max_length=500)
    description: str | None = None
    category_id: int | None = None
    subcategory_id: int | None = None
    material: str | None = Field(default=None, max_length=120)
    color: str | None = Field(default=None, max_length=80)
    packaging_type: str | None = Field(default=None, max_length=120)
    available_sizes: list[str] | None = None
    width: Decimal | None = Field(default=None, ge=0)
    height: Decimal | None = Field(default=None, ge=0)
    length: Decimal | None = Field(default=None, ge=0)
    thickness: Decimal | None = Field(default=None, ge=0)
    dimension_unit: str = Field(default="cm", max_length=10)
    thickness_unit: str = Field(default="µm", max_length=10)
    weight: Decimal | None = Field(default=None, ge=0)
    weight_unit: str = Field(default="kg", max_length=10)
    base_unit_label: str = Field(default="unité", max_length=30)
    moq: int = Field(default=1, ge=1)
    order_step: int = Field(default=1, ge=1)
    retail_price: Decimal | None = Field(default=None, ge=0)
    wholesale_price: Decimal | None = Field(default=None, ge=0)
    discount_price: Decimal | None = Field(default=None, ge=0)
    track_stock: bool = True
    stock_quantity: int = Field(default=0, ge=0)
    low_stock_threshold: int | None = Field(default=None, ge=0)
    allow_backorder: bool = False
    status: ProductStatus = ProductStatus.draft
    is_featured: bool = False
    is_best_seller: bool = False
    is_new: bool = False
    is_customizable: bool = False
    seo_title: str | None = Field(default=None, max_length=200)
    seo_description: str | None = Field(default=None, max_length=320)
    search_keywords: str | None = Field(default=None, max_length=500)
    needs_review: bool = False
    review_notes: str | None = None


class ProductCreate(ProductBase):
    pricing_tiers: list[TierIn] | None = None
    units: list[UnitIn] | None = None
    variants: list[VariantIn] | None = None
    attributes: list[AttributeValueIn] | None = None


class ProductUpdate(Lenient):
    """PATCH semantics: only provided fields change."""

    name: str | None = Field(default=None, max_length=220)
    sku: str | None = Field(default=None, max_length=80)
    slug: str | None = Field(default=None, max_length=240)
    internal_ref: str | None = None
    short_description: str | None = Field(default=None, max_length=500)
    description: str | None = None
    category_id: int | None = None
    subcategory_id: int | None = None
    material: str | None = None
    color: str | None = None
    packaging_type: str | None = None
    available_sizes: list[str] | None = None
    width: Decimal | None = Field(default=None, ge=0)
    height: Decimal | None = Field(default=None, ge=0)
    length: Decimal | None = Field(default=None, ge=0)
    thickness: Decimal | None = Field(default=None, ge=0)
    dimension_unit: str | None = None
    thickness_unit: str | None = None
    weight: Decimal | None = Field(default=None, ge=0)
    weight_unit: str | None = None
    base_unit_label: str | None = None
    moq: int | None = Field(default=None, ge=1)
    order_step: int | None = Field(default=None, ge=1)
    retail_price: Decimal | None = Field(default=None, ge=0)
    wholesale_price: Decimal | None = Field(default=None, ge=0)
    discount_price: Decimal | None = Field(default=None, ge=0)
    track_stock: bool | None = None
    low_stock_threshold: int | None = Field(default=None, ge=0)
    allow_backorder: bool | None = None
    status: ProductStatus | None = None
    is_featured: bool | None = None
    is_best_seller: bool | None = None
    is_new: bool | None = None
    is_customizable: bool | None = None
    seo_title: str | None = None
    seo_description: str | None = None
    search_keywords: str | None = None
    needs_review: bool | None = None
    review_notes: str | None = None


class CategoryRef(ORMModel):
    id: int
    name: str
    slug: str


class ProductListOut(ORMModel):
    id: int
    sku: str
    name: str
    slug: str
    short_description: str | None
    category: CategoryRef | None
    material: str | None
    color: str | None
    moq: int
    base_unit_label: str
    retail_price: MoneyOut | None
    discount_price: MoneyOut | None
    from_price: MoneyOut | None = None  # lowest public tier price, for "à partir de"
    stock_quantity: int
    track_stock: bool
    allow_backorder: bool
    status: ProductStatus
    is_featured: bool
    is_best_seller: bool
    is_new: bool
    is_customizable: bool
    primary_image: ImageOut | None
    has_tiers: bool = False


class ProductAdminListOut(ProductListOut):
    internal_ref: str | None
    wholesale_price: MoneyOut | None
    low_stock_threshold: int | None
    is_low_stock: bool
    needs_review: bool
    updated_at: datetime


class ProductDetailOut(ORMModel):
    id: int
    sku: str
    name: str
    slug: str
    short_description: str | None
    description: str | None
    category: CategoryRef | None
    subcategory: CategoryRef | None
    material: str | None
    color: str | None
    packaging_type: str | None
    available_sizes: list[str] | None
    width: DecOut | None
    height: DecOut | None
    length: DecOut | None
    thickness: DecOut | None
    dimension_unit: str
    thickness_unit: str
    weight: DecOut | None
    weight_unit: str
    base_unit_label: str
    moq: int
    order_step: int
    retail_price: MoneyOut | None
    discount_price: MoneyOut | None
    stock_quantity: int
    track_stock: bool
    allow_backorder: bool
    status: ProductStatus
    is_featured: bool
    is_best_seller: bool
    is_new: bool
    is_customizable: bool
    seo_title: str | None
    seo_description: str | None
    images: list[ImageOut]
    variants: list[VariantPublicOut]
    units: list[UnitOut]
    pricing_tiers: list[TierOut]
    attribute_values: list[AttributeValueOut]


class ProductAdminDetailOut(ProductDetailOut):
    internal_ref: str | None
    wholesale_price: MoneyOut | None
    category_id: int | None
    subcategory_id: int | None
    low_stock_threshold: int | None
    search_keywords: str | None
    needs_review: bool
    review_notes: str | None
    variants: list[VariantOut]  # type: ignore[assignment]
    archived_at: datetime | None
    created_at: datetime
    updated_at: datetime


class PriceQuoteOut(BaseModel):
    product_id: int
    variant_id: int | None
    unit_id: int | None
    unit_label: str
    units_per: int
    quantity: int
    base_quantity: int
    unit_price: MoneyOut
    reference_unit_price: MoneyOut
    line_total: MoneyOut
    savings: MoneyOut
    savings_percent: DecOut
    pricing_source: str
    moq: int
    meets_moq: bool
    in_stock: bool
    available_stock: int | None
    next_tier: dict | None = None
    message: str | None = None
