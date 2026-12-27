"""Packaging pricing engine — the single source of truth for every price shown or charged.

All prices are per *base unit* (e.g. one box). A customer may buy in a larger selling unit
(carton of 50, pallet of 2000): quantities are converted to base units first, then:

  candidates = retail (or variant) price
             + promotional price (if lower)
             + wholesale price            (approved B2B customers)
             + best matching quantity tier for the customer's price group
             + negotiated customer price  (customer_pricing, if valid)
  unit price = lowest candidate

MOQ is checked against the base quantity. The frontend never sends prices.
"""

from dataclasses import dataclass, field
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import CustomerPricing, PricingTier, Product, ProductUnit, ProductVariant, User
from app.models.enums import PriceGroup, ProductStatus, TierGroup

Q = Decimal("0.001")
ZERO = Decimal("0")


def money(v: Decimal | int | float) -> Decimal:
    return Decimal(v).quantize(Q, rounding=ROUND_HALF_UP)


@dataclass
class PriceQuote:
    product_id: int
    variant_id: int | None
    unit_id: int | None
    unit_label: str
    units_per: int
    quantity: int
    base_quantity: int
    unit_price: Decimal
    reference_unit_price: Decimal
    line_total: Decimal
    savings: Decimal
    savings_percent: Decimal
    pricing_source: str
    moq: int
    meets_moq: bool
    in_stock: bool
    available_stock: int | None
    next_tier: dict | None = None
    message: str | None = None
    errors: list[str] = field(default_factory=list)


def _tier_groups(group: PriceGroup) -> list[TierGroup]:
    return [TierGroup.all, TierGroup(group.value)]


def resolve_unit(product: Product, unit_id: int | None) -> ProductUnit | None:
    if unit_id is None:
        return next((u for u in product.units if u.is_default and u.is_active), None)
    unit = next((u for u in product.units if u.id == unit_id), None)
    if unit is None or not unit.is_active:
        raise AppError("Selling unit not available for this product", "invalid_unit", 422)
    return unit


def resolve_variant(product: Product, variant_id: int | None) -> ProductVariant | None:
    if variant_id is None:
        if any(v.is_active for v in product.variants):
            raise AppError("Please choose a product option", "variant_required", 422)
        return None
    variant = next((v for v in product.variants if v.id == variant_id), None)
    if variant is None or not variant.is_active:
        raise AppError("Product option not available", "invalid_variant", 422)
    return variant


def _negotiated(db: Session, user: User | None, product: Product, base_qty: int, base_price: Decimal) -> Decimal | None:
    if user is None:
        return None
    today = date.today()
    rows = db.scalars(
        select(CustomerPricing).where(
            CustomerPricing.user_id == user.id,
            CustomerPricing.product_id == product.id,
            CustomerPricing.is_active.is_(True),
            CustomerPricing.min_quantity <= base_qty,
        )
    ).all()
    best: Decimal | None = None
    for cp in rows:
        if cp.valid_from and cp.valid_from > today:
            continue
        if cp.valid_until and cp.valid_until < today:
            continue
        price = cp.unit_price if cp.unit_price is not None else base_price * (1 - cp.discount_percent / 100)
        best = price if best is None else min(best, price)
    return best


def quote(
    db: Session,
    product: Product,
    quantity: int,
    unit_id: int | None = None,
    variant_id: int | None = None,
    user: User | None = None,
    strict: bool = True,
) -> PriceQuote:
    if product.status != ProductStatus.active:
        raise AppError("This product is not available for sale", "product_unavailable", 422)
    if quantity < 1:
        raise AppError("Quantity must be at least 1", "invalid_quantity", 422)

    unit = resolve_unit(product, unit_id)
    variant = resolve_variant(product, variant_id)
    units_per = unit.units_per if unit else 1
    unit_label = unit.label if unit else product.base_unit_label
    base_qty = quantity * units_per
    group = user.price_group if user else PriceGroup.retail

    base_price = variant.retail_price if variant and variant.retail_price is not None else product.retail_price
    if base_price is None:
        raise AppError("Price on request — please ask for a quotation", "price_on_request", 422)
    base_price = Decimal(base_price)

    candidates: list[tuple[Decimal, str]] = [(base_price, "retail")]
    if product.discount_price is not None and not (variant and variant.retail_price is not None):
        if product.discount_price < base_price:
            candidates.append((Decimal(product.discount_price), "promotion"))
    if group != PriceGroup.retail:
        wp = variant.wholesale_price if variant and variant.wholesale_price is not None else product.wholesale_price
        if wp is not None:
            candidates.append((Decimal(wp), "wholesale"))

    groups = _tier_groups(group)
    tiers = [t for t in product.pricing_tiers if t.price_group in groups]
    for t in tiers:
        if t.min_quantity <= base_qty and (t.max_quantity is None or base_qty <= t.max_quantity):
            candidates.append((Decimal(t.unit_price), "tier"))

    negotiated = _negotiated(db, user, product, base_qty, base_price)
    if negotiated is not None:
        candidates.append((negotiated, "negotiated"))

    unit_price, source = min(candidates, key=lambda c: c[0])
    unit_price = money(unit_price)
    line_total = money(unit_price * base_qty)
    savings = money(max(ZERO, (base_price - unit_price) * base_qty))
    savings_pct = (
        ((base_price - unit_price) / base_price * 100).quantize(Decimal("0.1")) if base_price > 0 else Decimal("0")
    )

    next_tier = None
    upcoming = sorted((t for t in tiers if t.min_quantity > base_qty and t.unit_price < unit_price), key=lambda t: t.min_quantity)
    if upcoming:
        t = upcoming[0]
        next_tier = {
            "min_quantity": t.min_quantity,
            "unit_price": float(t.unit_price),
            "missing_base_units": t.min_quantity - base_qty,
        }

    available = None
    if product.track_stock:
        available = variant.stock_quantity if variant else product.stock_quantity
    in_stock = (not product.track_stock) or product.allow_backorder or (available is not None and available >= base_qty)

    errors: list[str] = []
    meets_moq = base_qty >= product.moq
    if not meets_moq:
        errors.append(f"Minimum order quantity is {product.moq} {product.base_unit_label}")
    if product.order_step > 1 and base_qty % product.order_step != 0:
        errors.append(f"Quantity must be a multiple of {product.order_step} {product.base_unit_label}")
    if not in_stock:
        errors.append("Requested quantity exceeds available stock")
    if strict and errors:
        raise AppError(errors[0], "pricing_rule", 422, {"errors": errors})

    return PriceQuote(
        product_id=product.id,
        variant_id=variant.id if variant else None,
        unit_id=unit.id if unit else None,
        unit_label=unit_label,
        units_per=units_per,
        quantity=quantity,
        base_quantity=base_qty,
        unit_price=unit_price,
        reference_unit_price=money(base_price),
        line_total=line_total,
        savings=savings,
        savings_percent=savings_pct,
        pricing_source=source,
        moq=product.moq,
        meets_moq=meets_moq,
        in_stock=in_stock,
        available_stock=available,
        next_tier=next_tier,
        message=errors[0] if errors else None,
        errors=errors,
    )


def from_price(product: Product) -> Decimal | None:
    """Lowest public (all/retail) price for 'à partir de' labels on product cards."""
    prices = [p for p in (product.retail_price, product.discount_price) if p is not None]
    prices += [t.unit_price for t in product.pricing_tiers if t.price_group in (TierGroup.all, TierGroup.retail)]
    return min(prices) if prices else None


def compute_totals(subtotal: Decimal, shipping_fee: Decimal, tax_rate: Decimal, prices_include_tax: bool) -> dict:
    subtotal = money(subtotal)
    shipping_fee = money(shipping_fee)
    gross = subtotal + shipping_fee
    rate = Decimal(str(tax_rate))
    if rate <= 0:
        tax = ZERO
        total = gross
    elif prices_include_tax:
        tax = money(gross - gross / (1 + rate / 100))
        total = gross
    else:
        tax = money(gross * rate / 100)
        total = gross + tax
    return {"subtotal": subtotal, "shipping_fee": shipping_fee, "tax_rate": rate, "tax_total": tax, "total": money(total)}
