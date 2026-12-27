from datetime import UTC, datetime, timedelta
from decimal import Decimal

from fastapi import APIRouter, Body, Depends, File, Form, Query, Request, UploadFile
from fastapi.responses import Response
from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.rate_limit import form_rate_limit
from app.dependencies.auth import DB, AdminUser, StaffUser
from app.models import (
    AuditLog,
    BusinessProfile,
    ContactMessage,
    ImportJob,
    InventoryMovement,
    Order,
    OrderItem,
    Product,
    ProductVariant,
    Quotation,
    User,
)
from app.models.enums import (
    BusinessStatus,
    ImportMode,
    ImportStatus,
    OrderStatus,
    ProductStatus,
    QuotationStatus,
    UserRole,
)
from app.repositories.base import get_or_404, paginate
from app.schemas.admin import (
    AuditOut,
    ContactIn,
    ContactOut,
    DashboardOut,
    ImportApplyIn,
    ImportJobListOut,
    ImportJobOut,
    InventoryRowOut,
    MovementOut,
    StockAdjustIn,
)
from app.schemas.common import Page
from app.services import importer, inventory, settings_service
from app.services.audit import audit

router = APIRouter()


# ================= settings =================
@router.get("/settings/public", tags=["Settings"], summary="Company info, currency, tax display rules")
def public_settings(db: DB):
    return settings_service.get_public(db)


@router.get("/admin/settings", tags=["Admin · Settings"])
def get_settings_admin(db: DB, user: StaffUser):
    return settings_service.get_all(db)


@router.put("/admin/settings", tags=["Admin · Settings"])
def update_settings(db: DB, admin: AdminUser, request: Request, values: dict = Body(...)):
    unknown = set(values) - set(settings_service.DEFAULTS)
    if unknown:
        raise AppError(f"Unknown settings: {', '.join(sorted(unknown))}", "unknown_setting", 422)
    if "tax_rate" in values:
        try:
            r = Decimal(str(values["tax_rate"]))
        except Exception as exc:
            raise AppError("tax_rate must be a number", "invalid_setting", 422) from exc
        if r < 0 or r > 100:
            raise AppError("tax_rate must be between 0 and 100", "invalid_setting", 422)
    result = settings_service.update(db, values)
    audit(db, admin, "update", "settings", None, {"keys": sorted(values)}, request)
    db.commit()
    return result


# ================= contact =================
@router.post("/contact", response_model=ContactOut, status_code=201, tags=["Contact"], dependencies=[Depends(form_rate_limit)])
def contact(data: ContactIn, db: DB):
    m = ContactMessage(**data.model_dump(mode="json"))
    db.add(m)
    db.commit()
    return m


@router.get("/admin/contact-messages", response_model=Page[ContactOut], tags=["Admin · Contact"])
def list_messages(db: DB, user: StaffUser, unread: bool | None = None, page: int = 1, page_size: int = 25):
    stmt = select(ContactMessage).order_by(ContactMessage.id.desc())
    if unread is not None:
        stmt = stmt.where(ContactMessage.is_read.is_(not unread))
    return paginate(db, stmt, page, page_size)


@router.patch("/admin/contact-messages/{message_id}", response_model=ContactOut, tags=["Admin · Contact"])
def mark_message(message_id: int, db: DB, user: StaffUser, is_read: bool = Body(embed=True)):
    m = get_or_404(db, ContactMessage, message_id, "Message")
    m.is_read = is_read
    db.commit()
    return m


@router.delete("/admin/contact-messages/{message_id}", status_code=204, tags=["Admin · Contact"])
def delete_message(message_id: int, db: DB, user: StaffUser):
    db.delete(get_or_404(db, ContactMessage, message_id, "Message"))
    db.commit()


# ================= inventory =================
@router.get("/admin/inventory", response_model=Page[InventoryRowOut], tags=["Admin · Inventory"])
def inventory_list(db: DB, user: StaffUser, q: str | None = None, low_stock: bool = False, page: int = 1, page_size: int = 50):
    stmt = select(Product).where(Product.status != ProductStatus.archived).order_by(Product.stock_quantity.asc(), Product.id)
    if q:
        stmt = stmt.where(Product.name.ilike(f"%{q}%") | Product.sku.ilike(f"%{q}%"))
    if low_stock:
        stmt = stmt.where(Product.track_stock.is_(True), Product.low_stock_threshold.is_not(None), Product.stock_quantity <= Product.low_stock_threshold)
    res = paginate(db, stmt, page, page_size)
    reserved = inventory.reserved_by_product(db)
    res["items"] = [
        {"product_id": p.id, "sku": p.sku, "name": p.name, "stock_quantity": p.stock_quantity, "reserved": reserved.get(p.id, 0),
         "available": p.stock_quantity, "low_stock_threshold": p.low_stock_threshold, "is_low_stock": p.is_low_stock,
         "track_stock": p.track_stock, "status": p.status.value}
        for p in res["items"]
    ]
    return res


@router.get("/admin/inventory/movements", response_model=Page[MovementOut], tags=["Admin · Inventory"])
def movements(db: DB, user: StaffUser, product_id: int | None = None, page: int = 1, page_size: int = 50):
    stmt = select(InventoryMovement).order_by(InventoryMovement.id.desc())
    if product_id:
        stmt = stmt.where(InventoryMovement.product_id == product_id)
    return paginate(db, stmt, page, page_size)


@router.post("/admin/inventory/movements", response_model=MovementOut, status_code=201, tags=["Admin · Inventory"],
             summary="Record a stock change (relative `change` or absolute `set_to`)")
def adjust_stock(data: StockAdjustIn, db: DB, user: StaffUser, request: Request):
    p = get_or_404(db, Product, data.product_id, "Product")
    v = None
    if data.variant_id:
        v = db.get(ProductVariant, data.variant_id)
        if v is None or v.product_id != p.id:
            raise AppError("Variant does not belong to this product", "invalid_variant", 422)
    if (data.change is None) == (data.set_to is None):
        raise AppError("Provide either 'change' or 'set_to'", "invalid_adjustment", 422)
    if data.set_to is not None:
        m = inventory.set_quantity(db, p, data.set_to, variant=v, reason=data.reason, note=data.note, user=user)
        if m is None:
            raise AppError("Quantity unchanged", "no_change", 422)
    else:
        if data.change == 0:
            raise AppError("Change cannot be 0", "no_change", 422)
        m = inventory.move(db, p, data.change, data.reason, variant=v, note=data.note, user=user)
    audit(db, user, "stock", "product", p.id, {"change": m.change, "balance": m.balance_after, "reason": data.reason.value}, request)
    db.commit()
    return m


@router.patch("/admin/inventory/{product_id}/threshold", tags=["Admin · Inventory"])
def set_threshold(product_id: int, db: DB, user: StaffUser, low_stock_threshold: int | None = Body(embed=True)):
    p = get_or_404(db, Product, product_id, "Product")
    if low_stock_threshold is not None and low_stock_threshold < 0:
        raise AppError("Threshold must be >= 0", "invalid_threshold", 422)
    p.low_stock_threshold = low_stock_threshold
    db.commit()
    return {"product_id": p.id, "low_stock_threshold": p.low_stock_threshold}


# ================= import / export =================
@router.post("/admin/import/preview", response_model=ImportJobOut, status_code=201, tags=["Admin · Import/Export"],
             summary="Step 1: upload CSV/XLSX/JSON and get a validated preview. Nothing is written to products.")
def import_preview(db: DB, user: StaffUser, file: UploadFile = File(...), mode: ImportMode = Form(ImportMode.preview),
                   create_missing_categories: bool = Form(False)):
    limit = get_settings().max_upload_mb * 1024 * 1024
    data = file.file.read(limit + 1)
    if len(data) > limit:
        raise AppError("File too large", "file_too_large", 413)
    job = importer.build_preview(db, file.filename or "import", data, mode, user, create_missing_categories)
    db.commit()
    return job


@router.get("/admin/import", response_model=Page[ImportJobListOut], tags=["Admin · Import/Export"])
def import_jobs(db: DB, user: StaffUser, page: int = 1, page_size: int = 20):
    return paginate(db, select(ImportJob).order_by(ImportJob.id.desc()), page, page_size)


@router.get("/admin/import/template", tags=["Admin · Import/Export"])
def import_template(user: StaffUser, format: str = Query("xlsx", pattern="^(csv|xlsx)$")):
    body, ctype, name = importer.template(format)
    return Response(body, media_type=ctype, headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.get("/admin/import/{job_id}", response_model=ImportJobOut, tags=["Admin · Import/Export"])
def import_job(job_id: int, db: DB, user: StaffUser):
    return get_or_404(db, ImportJob, job_id, "Import")


@router.post("/admin/import/{job_id}/apply", response_model=ImportJobOut, tags=["Admin · Import/Export"],
             summary="Step 2: apply a previewed import (requires confirm=true)")
def import_apply(job_id: int, data: ImportApplyIn, db: DB, user: StaffUser, request: Request):
    job = get_or_404(db, ImportJob, job_id, "Import")
    if not data.confirm:
        raise AppError("Set confirm=true to apply the import", "confirmation_required", 422)
    report = importer.apply_job(db, job, user, data.mode, data.row_numbers)
    audit(db, user, "import", "product", None, {"job": job.id, **report["counts"]}, request)
    db.commit()
    return job


@router.post("/admin/import/{job_id}/cancel", response_model=ImportJobOut, tags=["Admin · Import/Export"])
def import_cancel(job_id: int, db: DB, user: StaffUser):
    job = get_or_404(db, ImportJob, job_id, "Import")
    if job.status != ImportStatus.previewed:
        raise AppError("Only previews can be cancelled", "import_closed", 409)
    job.status = ImportStatus.cancelled
    db.commit()
    return job


@router.get("/admin/products-export", tags=["Admin · Import/Export"], summary="Export products (CSV or XLSX)")
def export_products(db: DB, user: StaffUser, format: str = Query("xlsx", pattern="^(csv|xlsx)$"), include_archived: bool = False):
    stmt = select(Product).options(selectinload(Product.category), selectinload(Product.pricing_tiers)).order_by(Product.sku)
    if not include_archived:
        stmt = stmt.where(Product.status != ProductStatus.archived)
    body, ctype, name = importer.export_products(list(db.scalars(stmt)), format)
    return Response(body, media_type=ctype, headers={"Content-Disposition": f'attachment; filename="{name}"'})


# ================= audit =================
@router.get("/admin/audit-logs", response_model=Page[AuditOut], tags=["Admin · Audit"])
def audit_logs(db: DB, admin: AdminUser, entity: str | None = None, entity_id: str | None = None, user_id: int | None = None,
               page: int = 1, page_size: int = 50):
    stmt = select(AuditLog).order_by(AuditLog.id.desc())
    if entity:
        stmt = stmt.where(AuditLog.entity == entity)
    if entity_id:
        stmt = stmt.where(AuditLog.entity_id == entity_id)
    if user_id:
        stmt = stmt.where(AuditLog.user_id == user_id)
    return paginate(db, stmt, page, page_size)


# ================= dashboard =================
@router.get("/admin/dashboard", response_model=DashboardOut, tags=["Admin · Dashboard"])
def dashboard(db: DB, user: StaffUser):
    valid = Order.status != OrderStatus.cancelled
    now = datetime.now(UTC)
    since = now - timedelta(days=30)
    revenue_total = db.scalar(select(func.coalesce(func.sum(Order.total), 0)).where(valid)) or 0
    revenue_30d = db.scalar(select(func.coalesce(func.sum(Order.total), 0)).where(valid, Order.created_at >= since)) or 0
    count = lambda stmt: db.scalar(stmt) or 0  # noqa: E731

    by_status = dict(db.execute(select(Order.status, func.count()).group_by(Order.status)).all())
    low = db.scalars(
        select(Product).where(Product.status == ProductStatus.active, Product.track_stock.is_(True), Product.low_stock_threshold.is_not(None),
                              Product.stock_quantity <= Product.low_stock_threshold).order_by(Product.stock_quantity).limit(10)
    ).all()
    recent = db.scalars(select(Order).order_by(Order.id.desc()).limit(8)).all()

    day_rows = db.execute(
        select(func.date(Order.created_at), func.count(), func.coalesce(func.sum(Order.total), 0))
        .where(valid, Order.created_at >= since).group_by(func.date(Order.created_at))
    ).all()
    per_day = {str(d): (n, float(t)) for d, n, t in day_rows}
    sales_by_day = []
    for i in range(29, -1, -1):
        d = (now - timedelta(days=i)).date().isoformat()
        n, t = per_day.get(d, (0, 0.0))
        sales_by_day.append({"date": d, "orders": n, "revenue": t})

    top = db.execute(
        select(OrderItem.product_name, func.sum(OrderItem.base_quantity), func.sum(OrderItem.line_total))
        .join(Order, Order.id == OrderItem.order_id).where(valid)
        .group_by(OrderItem.product_name).order_by(func.sum(OrderItem.line_total).desc()).limit(5)
    ).all()

    return {
        "revenue_total": Decimal(revenue_total),
        "revenue_30d": Decimal(revenue_30d),
        "orders_total": count(select(func.count()).select_from(Order)),
        "orders_pending": by_status.get(OrderStatus.pending, 0),
        "products_total": count(select(func.count()).select_from(Product).where(Product.status != ProductStatus.archived)),
        "products_active": count(select(func.count()).select_from(Product).where(Product.status == ProductStatus.active)),
        "customers_total": count(select(func.count()).select_from(User).where(User.role == UserRole.customer)),
        "business_customers": count(select(func.count()).select_from(BusinessProfile).where(BusinessProfile.status == BusinessStatus.approved)),
        "business_pending": count(select(func.count()).select_from(BusinessProfile).where(BusinessProfile.status == BusinessStatus.pending)),
        "quotations_pending": count(select(func.count()).select_from(Quotation).where(
            Quotation.status.in_([QuotationStatus.submitted, QuotationStatus.under_review, QuotationStatus.accepted]))),
        "low_stock_count": count(select(func.count()).select_from(Product).where(
            Product.status == ProductStatus.active, Product.track_stock.is_(True), Product.low_stock_threshold.is_not(None),
            Product.stock_quantity <= Product.low_stock_threshold)),
        "low_stock": [{"id": p.id, "sku": p.sku, "name": p.name, "stock_quantity": p.stock_quantity, "low_stock_threshold": p.low_stock_threshold} for p in low],
        "recent_orders": [{"id": o.id, "reference": o.reference, "customer_name": o.customer_name, "total": float(o.total),
                           "status": o.status.value, "created_at": o.created_at.isoformat()} for o in recent],
        "sales_by_day": sales_by_day,
        "orders_by_status": {(k.value if hasattr(k, "value") else k): v for k, v in by_status.items()},
        "top_products": [{"name": n, "quantity": int(q or 0), "revenue": float(r or 0)} for n, q, r in top],
        "currency": settings_service.get_value(db, "currency"),
    }
