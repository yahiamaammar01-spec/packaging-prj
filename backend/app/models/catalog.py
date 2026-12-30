from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, JSONType, TimestampMixin, enum_col
from app.models.enums import AttributeType, ProductStatus, TierGroup

Money = Numeric(12, 3)  # TND uses 3 decimals (millimes)
Measure = Numeric(10, 2)


class ProductCategory(TimestampMixin, Base):
    __tablename__ = "product_categories"

    id: Mapped[int] = mapped_column(primary_key=True)
    parent_id: Mapped[int | None] = mapped_column(ForeignKey("product_categories.id", ondelete="SET NULL"), index=True)
    name: Mapped[str] = mapped_column(String(160))
    slug: Mapped[str] = mapped_column(String(180), unique=True, index=True)
    description: Mapped[str | None] = mapped_column(Text)
    icon: Mapped[str | None] = mapped_column(String(60))
    image_url: Mapped[str | None] = mapped_column(String(500))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    seo_title: Mapped[str | None] = mapped_column(String(200))
    seo_description: Mapped[str | None] = mapped_column(String(320))

    parent: Mapped["ProductCategory | None"] = relationship(remote_side="ProductCategory.id", back_populates="children")
    children: Mapped[list["ProductCategory"]] = relationship(back_populates="parent")


class Product(TimestampMixin, Base):
    __tablename__ = "products"
    __table_args__ = (
        CheckConstraint("moq >= 1", name="moq_positive"),
        CheckConstraint("retail_price IS NULL OR retail_price >= 0", name="retail_price_non_negative"),
        CheckConstraint("wholesale_price IS NULL OR wholesale_price >= 0", name="wholesale_price_non_negative"),
        CheckConstraint("discount_price IS NULL OR discount_price >= 0", name="discount_price_non_negative"),
        Index("ix_products_status_featured", "status", "is_featured"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    sku: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    internal_ref: Mapped[str | None] = mapped_column(String(80), index=True)
    name: Mapped[str] = mapped_column(String(220))
    slug: Mapped[str] = mapped_column(String(240), unique=True, index=True)
    short_description: Mapped[str | None] = mapped_column(String(500))
    description: Mapped[str | None] = mapped_column(Text)

    category_id: Mapped[int | None] = mapped_column(ForeignKey("product_categories.id", ondelete="SET NULL"), index=True)
    subcategory_id: Mapped[int | None] = mapped_column(ForeignKey("product_categories.id", ondelete="SET NULL"), index=True)

    material: Mapped[str | None] = mapped_column(String(120))
    color: Mapped[str | None] = mapped_column(String(80))
    packaging_type: Mapped[str | None] = mapped_column(String(120))
    available_sizes: Mapped[list | None] = mapped_column(JSONType)
    width: Mapped[Decimal | None] = mapped_column(Measure)
    height: Mapped[Decimal | None] = mapped_column(Measure)
    length: Mapped[Decimal | None] = mapped_column(Measure)
    thickness: Mapped[Decimal | None] = mapped_column(Measure)
    dimension_unit: Mapped[str] = mapped_column(String(10), default="cm")
    thickness_unit: Mapped[str] = mapped_column(String(10), default="µm")
    weight: Mapped[Decimal | None] = mapped_column(Numeric(10, 3))
    weight_unit: Mapped[str] = mapped_column(String(10), default="kg")

    base_unit_label: Mapped[str] = mapped_column(String(30), default="unité")
    moq: Mapped[int] = mapped_column(Integer, default=1)
    order_step: Mapped[int] = mapped_column(Integer, default=1)

    retail_price: Mapped[Decimal | None] = mapped_column(Money)
    wholesale_price: Mapped[Decimal | None] = mapped_column(Money)
    discount_price: Mapped[Decimal | None] = mapped_column(Money)

    track_stock: Mapped[bool] = mapped_column(Boolean, default=True)
    stock_quantity: Mapped[int] = mapped_column(Integer, default=0)
    low_stock_threshold: Mapped[int | None] = mapped_column(Integer)
    allow_backorder: Mapped[bool] = mapped_column(Boolean, default=False)

    status: Mapped[ProductStatus] = mapped_column(enum_col(ProductStatus), default=ProductStatus.draft, index=True)
    is_featured: Mapped[bool] = mapped_column(Boolean, default=False)
    is_best_seller: Mapped[bool] = mapped_column(Boolean, default=False)
    is_new: Mapped[bool] = mapped_column(Boolean, default=False)
    is_customizable: Mapped[bool] = mapped_column(Boolean, default=False)

    seo_title: Mapped[str | None] = mapped_column(String(200))
    seo_description: Mapped[str | None] = mapped_column(String(320))
    search_keywords: Mapped[str | None] = mapped_column(String(500))

    needs_review: Mapped[bool] = mapped_column(Boolean, default=False)
    review_notes: Mapped[str | None] = mapped_column(Text)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    category: Mapped[ProductCategory | None] = relationship(foreign_keys=[category_id])
    subcategory: Mapped[ProductCategory | None] = relationship(foreign_keys=[subcategory_id])
    images: Mapped[list["ProductImage"]] = relationship(
        back_populates="product", cascade="all, delete-orphan", order_by="ProductImage.sort_order"
    )
    variants: Mapped[list["ProductVariant"]] = relationship(
        back_populates="product", cascade="all, delete-orphan", order_by="ProductVariant.sort_order"
    )
    attribute_values: Mapped[list["ProductAttributeValue"]] = relationship(
        back_populates="product", cascade="all, delete-orphan"
    )
    pricing_tiers: Mapped[list["PricingTier"]] = relationship(
        back_populates="product", cascade="all, delete-orphan", order_by="PricingTier.min_quantity"
    )
    units: Mapped[list["ProductUnit"]] = relationship(
        back_populates="product", cascade="all, delete-orphan", order_by="ProductUnit.units_per"
    )

    @property
    def primary_image(self) -> "ProductImage | None":
        if not self.images:
            return None
        return next((i for i in self.images if i.is_primary), self.images[0])

    @property
    def is_low_stock(self) -> bool:
        return self.track_stock and self.low_stock_threshold is not None and self.stock_quantity <= self.low_stock_threshold


class ProductImage(TimestampMixin, Base):
    __tablename__ = "product_images"

    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), index=True)
    url: Mapped[str] = mapped_column(String(500))
    stored_path: Mapped[str | None] = mapped_column(String(500))
    alt_text: Mapped[str | None] = mapped_column(String(220))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    is_primary: Mapped[bool] = mapped_column(Boolean, default=False)

    product: Mapped[Product] = relationship(back_populates="images")


class ProductVariant(TimestampMixin, Base):
    __tablename__ = "product_variants"

    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), index=True)
    sku: Mapped[str] = mapped_column(String(80), unique=True)
    name: Mapped[str] = mapped_column(String(160))
    options: Mapped[dict] = mapped_column(JSONType, default=dict)  # e.g. {"Taille": "30 cm", "Couleur": "Kraft"}
    retail_price: Mapped[Decimal | None] = mapped_column(Money)  # overrides product retail price when set
    wholesale_price: Mapped[Decimal | None] = mapped_column(Money)
    stock_quantity: Mapped[int] = mapped_column(Integer, default=0)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

    product: Mapped[Product] = relationship(back_populates="variants")


class ProductAttribute(TimestampMixin, Base):
    """Configurable specification definitions (cardboard type, capacity, handles, lid compatibility...)."""

    __tablename__ = "product_attributes"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(80), unique=True)
    name: Mapped[str] = mapped_column(String(160))
    data_type: Mapped[AttributeType] = mapped_column(enum_col(AttributeType), default=AttributeType.text)
    unit: Mapped[str | None] = mapped_column(String(20))
    options: Mapped[list | None] = mapped_column(JSONType)
    is_filterable: Mapped[bool] = mapped_column(Boolean, default=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)


class ProductAttributeValue(Base):
    __tablename__ = "product_attribute_values"
    __table_args__ = (UniqueConstraint("product_id", "attribute_id", name="uq_product_attribute"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), index=True)
    attribute_id: Mapped[int] = mapped_column(ForeignKey("product_attributes.id", ondelete="CASCADE"), index=True)
    value: Mapped[str] = mapped_column(String(500))

    product: Mapped[Product] = relationship(back_populates="attribute_values")
    attribute: Mapped[ProductAttribute] = relationship(lazy="joined")


class PricingTier(TimestampMixin, Base):
    """Quantity-based unit price, expressed per base unit of the product."""

    __tablename__ = "pricing_tiers"
    __table_args__ = (
        CheckConstraint("min_quantity >= 1", name="tier_min_positive"),
        CheckConstraint("max_quantity IS NULL OR max_quantity >= min_quantity", name="tier_range_valid"),
        CheckConstraint("unit_price >= 0", name="tier_price_non_negative"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), index=True)
    price_group: Mapped[TierGroup] = mapped_column(enum_col(TierGroup), default=TierGroup.all)
    min_quantity: Mapped[int] = mapped_column(Integer)
    max_quantity: Mapped[int | None] = mapped_column(Integer)
    unit_price: Mapped[Decimal] = mapped_column(Money)

    product: Mapped[Product] = relationship(back_populates="pricing_tiers")


class ProductUnit(TimestampMixin, Base):
    """Selling units with conversion to the base unit: 1 carton = 50 units, 1 pallet = 2000 units..."""

    __tablename__ = "product_units"
    __table_args__ = (
        UniqueConstraint("product_id", "code", name="uq_product_unit_code"),
        CheckConstraint("units_per >= 1", name="units_per_positive"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), index=True)
    code: Mapped[str] = mapped_column(String(30))  # unit, pack, carton, box, pallet, kg
    label: Mapped[str] = mapped_column(String(60))
    units_per: Mapped[int] = mapped_column(Integer, default=1)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

    product: Mapped[Product] = relationship(back_populates="units")
