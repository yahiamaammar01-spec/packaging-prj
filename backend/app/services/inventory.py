"""Stock bookkeeping. Every change goes through `move()` so the movement history is complete.

Model: `stock_quantity` is the quantity still available for sale. Placing an order deducts it
and records an active reservation (goods committed but not yet shipped). Shipping consumes the
reservation; cancelling releases it and puts the units back.
"""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import InventoryMovement, Order, Product, ProductVariant, StockReservation, User
from app.models.enums import MovementReason


def move(
    db: Session,
    product: Product,
    change: int,
    reason: MovementReason,
    variant: ProductVariant | None = None,
    reference: str | None = None,
    note: str | None = None,
    user: User | None = None,
    allow_negative: bool = False,
) -> InventoryMovement:
    target = variant if variant is not None else product
    new_balance = target.stock_quantity + change
    if new_balance < 0 and not allow_negative:
        raise AppError(f"Insufficient stock for {product.sku}", "insufficient_stock", 409)
    target.stock_quantity = new_balance
    if variant is not None:
        # keep the product-level figure as the sum of its variants
        product.stock_quantity = sum(v.stock_quantity for v in product.variants)
    m = InventoryMovement(
        product_id=product.id,
        variant_id=variant.id if variant else None,
        change=change,
        balance_after=new_balance,
        reason=reason,
        reference=reference,
        note=note,
        user_id=user.id if user else None,
    )
    db.add(m)
    return m


def set_quantity(db: Session, product: Product, quantity: int, variant: ProductVariant | None = None, **kw) -> InventoryMovement | None:
    current = (variant or product).stock_quantity
    if quantity == current:
        return None
    return move(db, product, quantity - current, variant=variant, **kw)


def reserve_for_order(db: Session, order: Order, lines: list[tuple[Product, ProductVariant | None, int]], user: User | None) -> None:
    for product, variant, base_qty in lines:
        if not product.track_stock:
            continue
        move(
            db, product, -base_qty, MovementReason.order, variant=variant, reference=order.reference,
            user=user, allow_negative=product.allow_backorder,
        )
        db.add(StockReservation(product_id=product.id, variant_id=variant.id if variant else None, order_id=order.id, quantity=base_qty))


def release_for_order(db: Session, order: Order, user: User | None) -> None:
    rows = db.scalars(select(StockReservation).where(StockReservation.order_id == order.id, StockReservation.status != "released")).all()
    for r in rows:
        product = db.get(Product, r.product_id)
        variant = db.get(ProductVariant, r.variant_id) if r.variant_id else None
        if product is not None:
            move(db, product, r.quantity, MovementReason.order_cancel, variant=variant, reference=order.reference, user=user)
        r.status = "released"


def consume_for_order(db: Session, order: Order) -> None:
    for r in db.scalars(select(StockReservation).where(StockReservation.order_id == order.id, StockReservation.status == "active")):
        r.status = "consumed"


def reserved_by_product(db: Session) -> dict[int, int]:
    rows = db.execute(
        select(StockReservation.product_id, func.sum(StockReservation.quantity))
        .where(StockReservation.status == "active")
        .group_by(StockReservation.product_id)
    ).all()
    return {pid: int(q or 0) for pid, q in rows}
