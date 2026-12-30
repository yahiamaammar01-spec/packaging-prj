from datetime import UTC, date, datetime
from decimal import Decimal

from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import Order, OrderItem, OrderStatusHistory, Payment, Quotation, QuotationItem, QuotationStatusHistory, User
from app.models.enums import OrderStatus, PaymentMethod, PaymentStatus, QuotationStatus
from app.schemas.quotation import QuotationOfferIn
from app.services import pricing, settings_service
from app.services.orders import make_reference

S = QuotationStatus

STAFF_TRANSITIONS: dict[S, set[S]] = {
    S.submitted: {S.under_review, S.info_required, S.rejected},
    S.under_review: {S.info_required, S.prepared, S.rejected},
    S.info_required: {S.under_review, S.rejected},
    S.prepared: {S.under_review, S.sent},
    S.sent: {S.prepared, S.expired, S.accepted, S.rejected},
    S.accepted: {S.converted},
    S.rejected: {S.under_review},
    S.expired: {S.prepared},
    S.converted: set(),
}


def _log(q: Quotation, new: S, user: User | None, note: str | None = None, changes: str | None = None) -> None:
    q.history.append(
        QuotationStatusHistory(from_status=q.status.value if q.status else None, to_status=new.value, note=note, changes=changes, changed_by_id=user.id if user else None)
    )


def log_edit(q: Quotation, user: User | None, changes: dict) -> None:
    if changes:
        summary = "; ".join(f"{k}: {v[0]!r} → {v[1]!r}" for k, v in changes.items())
        q.history.append(QuotationStatusHistory(from_status=q.status.value, to_status=q.status.value, note="Details edited", changes=summary, changed_by_id=user.id if user else None))


def set_status(q: Quotation, new: S, user: User | None, note: str | None = None) -> None:
    if new == q.status:
        return
    if new not in STAFF_TRANSITIONS[q.status]:
        raise AppError(f"Cannot move quotation from '{q.status.value}' to '{new.value}'", "invalid_transition", 409)
    if new == S.sent and not q.items:
        raise AppError("Prepare the offer (lines, lead time, validity) before sending", "offer_missing", 409)
    _log(q, new, user, note)
    q.status = new
    if new == S.sent:
        q.sent_at = datetime.now(UTC)


def refresh_expiry(q: Quotation) -> bool:
    if q.status == S.sent and q.valid_until and q.valid_until < date.today():
        _log(q, S.expired, None, "Offer validity date passed")
        q.status = S.expired
        return True
    return False


def prepare_offer(db: Session, q: Quotation, data: QuotationOfferIn, user: User) -> None:
    if q.status not in (S.submitted, S.under_review, S.info_required, S.prepared, S.sent, S.expired):
        raise AppError("Offer can no longer be edited", "offer_locked", 409)
    if data.valid_until < date.today():
        raise AppError("Validity date must be today or later", "invalid_validity", 422)
    q.items.clear()
    subtotal = Decimal("0")
    for it in data.items:
        line = pricing.money(it.unit_price * it.quantity)
        subtotal += line
        q.items.append(QuotationItem(description=it.description, product_id=it.product_id, quantity=it.quantity, unit_price=pricing.money(it.unit_price), line_total=line))
    q.offer_subtotal = pricing.money(subtotal)
    q.offer_shipping_fee = pricing.money(data.shipping_fee)
    q.offer_total = pricing.money(subtotal + data.shipping_fee)
    q.lead_time_days = data.lead_time_days
    q.valid_until = data.valid_until
    q.offer_message = data.offer_message
    if q.status != S.prepared:
        _log(q, S.prepared, user, "Commercial offer prepared")
        q.status = S.prepared
    else:
        q.history.append(QuotationStatusHistory(from_status=S.prepared.value, to_status=S.prepared.value, note="Offer updated", changed_by_id=user.id))
    db.flush()


def customer_respond(q: Quotation, accept: bool, user: User | None, note: str | None) -> None:
    refresh_expiry(q)
    if q.status != S.sent:
        raise AppError("This offer cannot be answered (not sent, expired or already answered)", "offer_not_open", 409)
    new = S.accepted if accept else S.rejected
    _log(q, new, user, note or ("Accepted by customer" if accept else "Rejected by customer"))
    q.status = new
    q.responded_at = datetime.now(UTC)
    q.customer_response_note = note


def convert_to_order(db: Session, q: Quotation, user: User) -> Order:
    if q.status != S.accepted:
        raise AppError("Only accepted quotations can be converted to an order", "not_accepted", 409)
    cfg = settings_service.get_all(db)
    totals = pricing.compute_totals(q.offer_subtotal or Decimal(0), q.offer_shipping_fee or Decimal(0), Decimal(str(cfg["tax_rate"])), bool(cfg["prices_include_tax"]))
    order = Order(
        reference=f"TMP-Q-{q.id}",
        user_id=q.user_id,
        status=OrderStatus.confirmed,
        customer_name=q.contact_name,
        email=q.email,
        phone=q.phone,
        company_name=q.company_name,
        address_line1=q.delivery_location or "À confirmer",
        city=q.delivery_location or "À confirmer",
        notes=f"Commande issue du devis {q.reference}",
        shipping_method_name="Selon devis",
        currency=cfg["currency"],
        subtotal=totals["subtotal"],
        shipping_fee=totals["shipping_fee"],
        tax_rate=totals["tax_rate"],
        tax_total=totals["tax_total"],
        prices_include_tax=bool(cfg["prices_include_tax"]),
        total=totals["total"],
        payment_method=PaymentMethod.cash_on_delivery,
        payment_status=PaymentStatus.pending,
        quotation_id=q.id,
    )
    for it in q.items:
        order.items.append(
            OrderItem(product_id=it.product_id, sku=None, product_name=it.description, unit_label="unité", units_per=1,
                      quantity=it.quantity, base_quantity=it.quantity, unit_price=it.unit_price, reference_unit_price=it.unit_price,
                      line_total=it.line_total, pricing_source="quotation")
        )
    order.history.append(OrderStatusHistory(from_status=None, to_status=OrderStatus.confirmed.value, note=f"Created from quotation {q.reference}", changed_by_id=user.id))
    order.payments.append(Payment(method=PaymentMethod.cash_on_delivery, amount=totals["total"]))
    db.add(order)
    db.flush()
    order.reference = make_reference("CMD", order.id)
    _log(q, S.converted, user, f"Converted to order {order.reference}")
    q.status = S.converted
    q.converted_order_id = order.id
    db.flush()
    return order
