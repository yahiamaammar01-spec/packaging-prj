import csv
import io
from datetime import date, datetime, time

from fastapi import APIRouter, Query, Request
from fastapi.responses import Response
from sqlalchemy import or_, select
from sqlalchemy.orm import selectinload

from app.dependencies.auth import DB, StaffUser
from app.models import Order
from app.models.enums import OrderStatus, PaymentStatus
from app.repositories.base import apply_sort, apply_updates, get_or_404, paginate
from app.schemas.commerce import OrderAdminOut, OrderAdminUpdate, OrderListOut, OrderStatusIn
from app.schemas.common import Page
from app.services import orders as order_service
from app.services.audit import audit

router = APIRouter(prefix="/admin/orders", tags=["Admin · Orders"])
SORTABLE = {"id", "created_at", "total", "status", "reference"}


def _filtered(q, status, payment_status, date_from, date_to, user_id):
    stmt = select(Order).options(selectinload(Order.items))
    if status:
        stmt = stmt.where(Order.status.in_(status))
    if payment_status:
        stmt = stmt.where(Order.payment_status == payment_status)
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(Order.reference.ilike(like), Order.customer_name.ilike(like), Order.email.ilike(like),
                              Order.phone.ilike(like), Order.company_name.ilike(like), Order.city.ilike(like)))
    if date_from:
        stmt = stmt.where(Order.created_at >= datetime.combine(date_from, time.min))
    if date_to:
        stmt = stmt.where(Order.created_at <= datetime.combine(date_to, time.max))
    if user_id:
        stmt = stmt.where(Order.user_id == user_id)
    return stmt


@router.get("", response_model=Page[OrderListOut])
def list_orders(db: DB, user: StaffUser, q: str | None = None, status: list[OrderStatus] | None = Query(default=None),
                payment_status: PaymentStatus | None = None, date_from: date | None = None, date_to: date | None = None,
                user_id: int | None = None, sort: str = "-created_at", page: int = 1, page_size: int = 25):
    stmt = apply_sort(_filtered(q, status, payment_status, date_from, date_to, user_id), Order, sort, SORTABLE, "-created_at")
    res = paginate(db, stmt, page, page_size)
    res["items"] = [{**OrderListOut.model_validate(o).model_dump(), "item_count": len(o.items)} for o in res["items"]]
    return res


@router.get("/export.csv", summary="Export filtered orders as CSV (Excel-friendly)")
def export_orders(db: DB, user: StaffUser, q: str | None = None, status: list[OrderStatus] | None = Query(default=None),
                  date_from: date | None = None, date_to: date | None = None):
    rows = db.scalars(_filtered(q, status, None, date_from, date_to, None).order_by(Order.id.desc())).unique().all()
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";")
    w.writerow(["Référence", "Date", "Statut", "Client", "Société", "Matricule fiscal", "Email", "Téléphone", "Adresse", "Ville",
                "Code postal", "Livraison", "Sous-total", "Frais de livraison", "TVA", "Total", "Devise", "Paiement", "Statut paiement", "Articles"])
    for o in rows:
        w.writerow([o.reference, o.created_at.strftime("%Y-%m-%d %H:%M"), o.status.value, o.customer_name, o.company_name or "", o.tax_id or "",
                    o.email, o.phone, o.address_line1, o.city, o.postal_code or "", o.shipping_method_name or "", o.subtotal, o.shipping_fee,
                    o.tax_total, o.total, o.currency, o.payment_method.value, o.payment_status.value,
                    " | ".join(f"{i.quantity} x {i.product_name} ({i.sku or '-'})" for i in o.items)])
    stamp = datetime.now().strftime("%Y%m%d-%H%M")
    return Response(buf.getvalue().encode("utf-8-sig"), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="commandes-{stamp}.csv"'})


@router.get("/{order_id}", response_model=OrderAdminOut)
def get_order(order_id: int, db: DB, user: StaffUser):
    return get_or_404(db, Order, order_id, "Order")


@router.patch("/{order_id}", response_model=OrderAdminOut)
@router.put("/{order_id}", response_model=OrderAdminOut)
def update_order(order_id: int, data: OrderAdminUpdate, db: DB, user: StaffUser, request: Request):
    """Edits contact/delivery details or notes. Line items and prices are never edited after the fact."""
    o = get_or_404(db, Order, order_id, "Order")
    changes = apply_updates(o, data.model_dump(exclude_unset=True))
    audit(db, user, "update", "order", o.id, changes, request)
    db.commit()
    return o


@router.post("/{order_id}/status", response_model=OrderAdminOut)
def change_status(order_id: int, data: OrderStatusIn, db: DB, user: StaffUser, request: Request):
    o = get_or_404(db, Order, order_id, "Order")
    old = o.status.value
    order_service.change_status(db, o, data.status, user, data.note)
    audit(db, user, "status", "order", o.id, {"from": old, "to": data.status.value}, request)
    db.commit()
    return o


@router.delete("/{order_id}", response_model=OrderAdminOut, summary="Orders are never deleted: this cancels the order")
def cancel_order(order_id: int, db: DB, user: StaffUser, request: Request):
    o = get_or_404(db, Order, order_id, "Order")
    order_service.change_status(db, o, OrderStatus.cancelled, user, "Cancelled by staff")
    audit(db, user, "cancel", "order", o.id, None, request)
    db.commit()
    return o
