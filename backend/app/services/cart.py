from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.errors import AppError, NotFound
from app.core.security import random_token
from app.models import Cart, CartItem, Product, ShippingMethod, User
from app.services import pricing, settings_service

ZERO = Decimal("0")


def _load(db: Session, stmt) -> Cart | None:
    return db.scalars(
        stmt.options(
            selectinload(Cart.items).selectinload(CartItem.product).selectinload(Product.units),
            selectinload(Cart.items).selectinload(CartItem.product).selectinload(Product.variants),
            selectinload(Cart.items).selectinload(CartItem.product).selectinload(Product.pricing_tiers),
            selectinload(Cart.items).selectinload(CartItem.product).selectinload(Product.images),
        )
    ).first()


def get_cart(db: Session, user: User | None, token: str | None, create: bool = True) -> Cart | None:
    cart = None
    if user is not None:
        cart = _load(db, select(Cart).where(Cart.user_id == user.id))
        if token:
            guest = _load(db, select(Cart).where(Cart.token == token, Cart.user_id.is_(None)))
            if guest is not None:
                if cart is None:
                    guest.user_id = user.id
                    db.flush()
                    return guest
                merge(db, guest, cart)
    elif token:
        cart = _load(db, select(Cart).where(Cart.token == token, Cart.user_id.is_(None)))
    if cart is None and create:
        cart = Cart(token=random_token(24), user_id=user.id if user else None)
        db.add(cart)
        db.flush()
    return cart


def merge(db: Session, source: Cart, target: Cart) -> None:
    for item in list(source.items):
        existing = next(
            (i for i in target.items if i.product_id == item.product_id and i.variant_id == item.variant_id and i.unit_id == item.unit_id),
            None,
        )
        if existing:
            existing.quantity = max(existing.quantity, item.quantity)
        else:
            target.items.append(CartItem(product_id=item.product_id, variant_id=item.variant_id, unit_id=item.unit_id, quantity=item.quantity))
    db.delete(source)
    db.flush()


def add_item(db: Session, cart: Cart, user: User | None, product_id: int, quantity: int, unit_id: int | None, variant_id: int | None) -> None:
    product = db.get(Product, product_id)
    if product is None:
        raise NotFound("Product")
    existing = next((i for i in cart.items if i.product_id == product_id and i.variant_id == variant_id and i.unit_id == unit_id), None)
    new_qty = quantity + (existing.quantity if existing else 0)
    pricing.quote(db, product, new_qty, unit_id, variant_id, user)  # validates MOQ, stock, unit, variant
    if existing:
        existing.quantity = new_qty
    else:
        cart.items.append(CartItem(product_id=product_id, variant_id=variant_id, unit_id=unit_id, quantity=quantity))
    db.flush()


def update_item(db: Session, cart: Cart, user: User | None, item_id: int, quantity: int, unit_id: int | None) -> None:
    item = next((i for i in cart.items if i.id == item_id), None)
    if item is None:
        raise NotFound("Cart item")
    target_unit = unit_id if unit_id is not None else item.unit_id
    pricing.quote(db, item.product, quantity, target_unit, item.variant_id, user)
    item.quantity = quantity
    item.unit_id = target_unit
    db.flush()


def remove_item(db: Session, cart: Cart, item_id: int) -> None:
    item = next((i for i in cart.items if i.id == item_id), None)
    if item is None:
        raise NotFound("Cart item")
    cart.items.remove(item)
    db.flush()


def priced_lines(db: Session, cart: Cart, user: User | None) -> list[dict]:
    lines = []
    for item in cart.items:
        p = item.product
        line = {
            "id": item.id,
            "product_id": p.id,
            "product_name": p.name,
            "product_slug": p.slug,
            "sku": p.sku,
            "image_url": p.primary_image.url if p.primary_image else None,
            "variant_id": item.variant_id,
            "variant_name": item.variant.name if item.variant else None,
            "unit_id": item.unit_id,
            "quantity": item.quantity,
            "moq": p.moq,
            "error": None,
        }
        try:
            q = pricing.quote(db, p, item.quantity, item.unit_id, item.variant_id, user, strict=False)
            line.update(
                unit_label=q.unit_label, units_per=q.units_per, base_quantity=q.base_quantity, unit_price=q.unit_price,
                reference_unit_price=q.reference_unit_price, line_total=q.line_total, savings=q.savings,
                pricing_source=q.pricing_source, next_tier=q.next_tier, error=q.message,
            )
        except AppError as e:
            line.update(
                unit_label=item.unit.label if item.unit else p.base_unit_label, units_per=item.unit.units_per if item.unit else 1,
                base_quantity=item.quantity, unit_price=ZERO, reference_unit_price=ZERO, line_total=ZERO,
                savings=ZERO, pricing_source="unavailable", error=e.message,
            )
        lines.append(line)
    return lines


def shipping_fee_for(method: ShippingMethod | None, subtotal: Decimal) -> Decimal | None:
    if method is None:
        return None
    if method.free_above is not None and subtotal >= method.free_above:
        return ZERO
    return Decimal(method.fee)


def cart_view(db: Session, cart: Cart, user: User | None, shipping_method_id: int | None = None) -> dict:
    cfg = settings_service.get_all(db)
    lines = priced_lines(db, cart, user)
    subtotal = sum((line["line_total"] for line in lines), ZERO)
    savings = sum((line["savings"] for line in lines), ZERO)
    method = db.get(ShippingMethod, shipping_method_id) if shipping_method_id else None
    fee = shipping_fee_for(method, subtotal)
    totals = pricing.compute_totals(subtotal, fee or ZERO, Decimal(str(cfg["tax_rate"])), bool(cfg["prices_include_tax"]))
    return {
        "token": cart.token,
        "items": lines,
        "item_count": len(lines),
        "valid": bool(lines) and all(line["error"] is None for line in lines),
        "totals": {**totals, "savings": pricing.money(savings), "shipping_fee": fee, "prices_include_tax": bool(cfg["prices_include_tax"]), "currency": cfg["currency"]},
    }
