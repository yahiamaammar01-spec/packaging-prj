from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy.orm import Session

from app.core.errors import AppError, NotFound
from app.models import Address, Cart, Order, OrderItem, OrderStatusHistory, Payment, ShippingMethod, User
from app.models.enums import OrderStatus, PaymentMethod, PaymentStatus
from app.schemas.commerce import CheckoutIn
from app.services import inventory, pricing, settings_service
from app.services.cart import shipping_fee_for

ZERO = Decimal("0")

TRANSITIONS: dict[OrderStatus, set[OrderStatus]] = {
    OrderStatus.pending: {OrderStatus.confirmed, OrderStatus.cancelled},
    OrderStatus.confirmed: {OrderStatus.processing, OrderStatus.ready_for_shipment, OrderStatus.cancelled},
    OrderStatus.processing: {OrderStatus.ready_for_shipment, OrderStatus.cancelled},
    OrderStatus.ready_for_shipment: {OrderStatus.shipped, OrderStatus.cancelled},
    OrderStatus.shipped: {OrderStatus.delivered},
    OrderStatus.delivered: set(),
    OrderStatus.cancelled: set(),
}


def make_reference(prefix: str, obj_id: int) -> str:
    return f"{prefix}-{datetime.now(UTC):%Y}-{obj_id:05d}"


def place_order(db: Session, cart: Cart, user: User | None, data: CheckoutIn) -> Order:
    cfg = settings_service.get_all(db)
    if not cart.items:
        raise AppError("Your cart is empty", "empty_cart", 422)
    if user is None and not cfg.get("allow_guest_checkout", True):
        raise AppError("Please sign in to place an order", "login_required", 401)
    if data.payment_method.value not in cfg.get("payment_methods", ["cash_on_delivery"]):
        raise AppError("Payment method not available", "invalid_payment_method", 422)

    method = db.get(ShippingMethod, data.shipping_method_id)
    if method is None or not method.is_active:
        raise AppError("Choose a valid delivery method", "invalid_shipping_method", 422)

    # Address: saved address (owned by user) or inline fields
    addr = {}
    if data.address_id is not None:
        a = db.get(Address, data.address_id)
        if a is None or user is None or a.user_id != user.id:
            raise NotFound("Address")
        addr = dict(address_line1=a.line1, address_line2=a.line2, city=a.city, governorate=a.governorate, postal_code=a.postal_code, country=a.country)
    else:
        if not data.address_line1 or not data.city:
            raise AppError("Delivery address and city are required", "address_required", 422)
        addr = dict(address_line1=data.address_line1, address_line2=data.address_line2, city=data.city, governorate=data.governorate, postal_code=data.postal_code, country="TN")

    # Price every line server-side (strict: MOQ, stock, availability)
    priced = []
    for item in cart.items:
        q = pricing.quote(db, item.product, item.quantity, item.unit_id, item.variant_id, user, strict=True)
        priced.append((item, q))

    subtotal = sum((q.line_total for _, q in priced), ZERO)
    min_amount = Decimal(str(cfg.get("min_order_amount") or 0))
    if subtotal < min_amount:
        raise AppError(f"Minimum order amount is {min_amount} {cfg['currency']}", "min_order_amount", 422)
    discount_total = sum((q.savings for _, q in priced), ZERO)
    fee = shipping_fee_for(method, subtotal) or ZERO
    totals = pricing.compute_totals(subtotal, fee, Decimal(str(cfg["tax_rate"])), bool(cfg["prices_include_tax"]))

    order = Order(
        reference=f"TMP-{datetime.now(UTC).timestamp()}",
        user_id=user.id if user else None,
        status=OrderStatus.pending,
        customer_name=data.customer_name,
        email=str(data.email).lower(),
        phone=data.phone,
        company_name=data.company_name,
        tax_id=data.tax_id,
        notes=data.notes,
        shipping_method_id=method.id,
        shipping_method_name=method.name,
        price_group=(user.price_group.value if user else "retail"),
        currency=cfg["currency"],
        subtotal=totals["subtotal"],
        discount_total=pricing.money(discount_total),
        shipping_fee=totals["shipping_fee"],
        tax_rate=totals["tax_rate"],
        tax_total=totals["tax_total"],
        prices_include_tax=bool(cfg["prices_include_tax"]),
        total=totals["total"],
        payment_method=data.payment_method,
        payment_status=PaymentStatus.pending,
        **addr,
    )
    for item, q in priced:
        order.items.append(
            OrderItem(
                product_id=item.product_id,
                variant_id=item.variant_id,
                sku=item.variant.sku if item.variant else item.product.sku,
                product_name=item.product.name,
                variant_name=item.variant.name if item.variant else None,
                unit_label=q.unit_label,
                units_per=q.units_per,
                quantity=q.quantity,
                base_quantity=q.base_quantity,
                unit_price=q.unit_price,
                reference_unit_price=q.reference_unit_price,
                line_total=q.line_total,
                pricing_source=q.pricing_source,
            )
        )
    order.history.append(OrderStatusHistory(from_status=None, to_status=OrderStatus.pending.value, note="Order placed", changed_by_id=user.id if user else None))
    order.payments.append(Payment(method=data.payment_method, amount=totals["total"], status=PaymentStatus.pending))
    db.add(order)
    db.flush()
    order.reference = make_reference("CMD", order.id)

    inventory.reserve_for_order(db, order, [(i.product, i.variant, q.base_quantity) for i, q in priced], user)

    if data.save_address and user is not None and data.address_id is None:
        has_default = any(a.is_default for a in user.addresses)
        db.add(Address(user_id=user.id, full_name=data.customer_name, phone=data.phone, company_name=data.company_name,
                       line1=addr["address_line1"], line2=addr["address_line2"], city=addr["city"],
                       governorate=addr["governorate"], postal_code=addr["postal_code"], is_default=not has_default))

    cart.items.clear()
    db.flush()
    return order


def change_status(db: Session, order: Order, new_status: OrderStatus, user: User | None, note: str | None = None, force: bool = False) -> Order:
    if new_status == order.status:
        return order
    if not force and new_status not in TRANSITIONS[order.status]:
        raise AppError(f"Cannot change order from '{order.status.value}' to '{new_status.value}'", "invalid_transition", 409)
    old = order.status
    if new_status == OrderStatus.cancelled:
        inventory.release_for_order(db, order, user)
        order.cancelled_at = datetime.now(UTC)
    elif new_status == OrderStatus.shipped:
        inventory.consume_for_order(db, order)
    elif new_status == OrderStatus.delivered and order.payment_method == PaymentMethod.cash_on_delivery:
        order.payment_status = PaymentStatus.paid
        for p in order.payments:
            if p.status == PaymentStatus.pending:
                p.status = PaymentStatus.paid
                p.paid_at = datetime.now(UTC)
    order.status = new_status
    order.history.append(OrderStatusHistory(from_status=old.value, to_status=new_status.value, note=note, changed_by_id=user.id if user else None))
    db.flush()
    return order
