from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, utcnow, TimestampMixin, enum_col
from app.models.catalog import Money
from app.models.enums import QuotationFileKind, QuotationStatus


class Quotation(TimestampMixin, Base):
    __tablename__ = "quotations"

    id: Mapped[int] = mapped_column(primary_key=True)
    reference: Mapped[str] = mapped_column(String(30), unique=True, index=True)
    access_token: Mapped[str] = mapped_column(String(64), index=True)  # lets guests follow their request
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    status: Mapped[QuotationStatus] = mapped_column(enum_col(QuotationStatus), default=QuotationStatus.submitted, index=True)

    # Customer contact
    contact_name: Mapped[str] = mapped_column(String(160))
    email: Mapped[str] = mapped_column(String(255), index=True)
    phone: Mapped[str] = mapped_column(String(40))
    company_name: Mapped[str | None] = mapped_column(String(200))
    delivery_location: Mapped[str | None] = mapped_column(String(255))

    # Requested specifications
    product_type: Mapped[str] = mapped_column(String(160))
    related_product_id: Mapped[int | None] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"))
    material: Mapped[str | None] = mapped_column(String(160))
    width: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    height: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    length: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    thickness: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    dimension_unit: Mapped[str] = mapped_column(String(10), default="cm")
    color: Mapped[str | None] = mapped_column(String(120))
    quantity: Mapped[int] = mapped_column(Integer)
    printing_required: Mapped[bool] = mapped_column(Boolean, default=False)
    printing_colors: Mapped[int | None] = mapped_column(Integer)
    printing_details: Mapped[str | None] = mapped_column(Text)
    instructions: Mapped[str | None] = mapped_column(Text)
    desired_date: Mapped[date | None] = mapped_column(Date)

    # Commercial offer (set by staff)
    offer_subtotal: Mapped[Decimal | None] = mapped_column(Money)
    offer_shipping_fee: Mapped[Decimal | None] = mapped_column(Money)
    offer_total: Mapped[Decimal | None] = mapped_column(Money)
    lead_time_days: Mapped[int | None] = mapped_column(Integer)
    valid_until: Mapped[date | None] = mapped_column(Date)
    offer_message: Mapped[str | None] = mapped_column(Text)  # visible to the customer
    internal_notes: Mapped[str | None] = mapped_column(Text)  # staff only
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    responded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    customer_response_note: Mapped[str | None] = mapped_column(Text)
    converted_order_id: Mapped[int | None] = mapped_column(ForeignKey("orders.id", ondelete="SET NULL"))

    items: Mapped[list["QuotationItem"]] = relationship(back_populates="quotation", cascade="all, delete-orphan", order_by="QuotationItem.id")
    files: Mapped[list["QuotationFile"]] = relationship(back_populates="quotation", cascade="all, delete-orphan")
    history: Mapped[list["QuotationStatusHistory"]] = relationship(
        back_populates="quotation", cascade="all, delete-orphan", order_by="QuotationStatusHistory.id"
    )


class QuotationItem(Base):
    """A line of the commercial offer prepared by staff."""

    __tablename__ = "quotation_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    quotation_id: Mapped[int] = mapped_column(ForeignKey("quotations.id", ondelete="CASCADE"), index=True)
    product_id: Mapped[int | None] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"))
    description: Mapped[str] = mapped_column(String(500))
    quantity: Mapped[int] = mapped_column(Integer)
    unit_price: Mapped[Decimal] = mapped_column(Money)
    line_total: Mapped[Decimal] = mapped_column(Money)

    quotation: Mapped[Quotation] = relationship(back_populates="items")


class QuotationFile(Base):
    __tablename__ = "quotation_files"

    id: Mapped[int] = mapped_column(primary_key=True)
    quotation_id: Mapped[int] = mapped_column(ForeignKey("quotations.id", ondelete="CASCADE"), index=True)
    kind: Mapped[QuotationFileKind] = mapped_column(enum_col(QuotationFileKind), default=QuotationFileKind.reference)
    original_name: Mapped[str] = mapped_column(String(255))
    stored_path: Mapped[str] = mapped_column(String(500))
    content_type: Mapped[str] = mapped_column(String(120))
    size_bytes: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    quotation: Mapped[Quotation] = relationship(back_populates="files")


class QuotationStatusHistory(Base):
    __tablename__ = "quotation_status_history"

    id: Mapped[int] = mapped_column(primary_key=True)
    quotation_id: Mapped[int] = mapped_column(ForeignKey("quotations.id", ondelete="CASCADE"), index=True)
    from_status: Mapped[str | None] = mapped_column(String(40))
    to_status: Mapped[str] = mapped_column(String(40))
    note: Mapped[str | None] = mapped_column(Text)
    changes: Mapped[str | None] = mapped_column(Text)  # summary of edited fields
    changed_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    quotation: Mapped[Quotation] = relationship(back_populates="history")
