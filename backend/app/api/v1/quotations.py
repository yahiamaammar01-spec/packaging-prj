import json
from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, File, Form, Query, Request, UploadFile
from pydantic import BaseModel, EmailStr, Field, ValidationError
from sqlalchemy import or_, select
from sqlalchemy.orm import selectinload

from app.core.config import get_settings
from app.core.errors import AppError, Forbidden, NotFound
from app.core.rate_limit import form_rate_limit
from app.core.security import random_token
from app.dependencies.auth import DB, OptionalUser, StaffUser
from app.models import Quotation, QuotationFile, QuotationStatusHistory
from app.models.enums import QuotationFileKind, QuotationStatus
from app.repositories.base import apply_updates, get_or_404, paginate
from app.schemas.common import Page
from app.schemas.commerce import OrderAdminOut
from app.schemas.quotation import (
    QuotationAdminOut,
    QuotationAdminUpdate,
    QuotationListOut,
    QuotationOfferIn,
    QuotationPublicOut,
    QuotationResponseIn,
    QuotationStatusIn,
    QuotationSubmittedOut,
)
from app.services import files, quotations as qs
from app.services.audit import audit
from app.services.orders import make_reference

router = APIRouter(tags=["Quotations"])


class QuotationRequestIn(BaseModel):
    contact_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    phone: str = Field(min_length=6, max_length=40)
    company_name: str | None = Field(default=None, max_length=200)
    delivery_location: str | None = Field(default=None, max_length=255)
    product_type: str = Field(min_length=2, max_length=160)
    related_product_id: int | None = None
    material: str | None = Field(default=None, max_length=160)
    width: Decimal | None = Field(default=None, ge=0)
    height: Decimal | None = Field(default=None, ge=0)
    length: Decimal | None = Field(default=None, ge=0)
    thickness: Decimal | None = Field(default=None, ge=0)
    dimension_unit: str = Field(default="cm", max_length=10)
    color: str | None = Field(default=None, max_length=120)
    quantity: int = Field(ge=1, le=100_000_000)
    printing_required: bool = False
    printing_colors: int | None = Field(default=None, ge=0, le=12)
    printing_details: str | None = Field(default=None, max_length=3000)
    instructions: str | None = Field(default=None, max_length=5000)
    desired_date: date | None = None


def _load(db, cond) -> Quotation | None:
    return db.scalar(select(Quotation).where(cond).options(selectinload(Quotation.items), selectinload(Quotation.files), selectinload(Quotation.history)))


@router.post("/quotations", response_model=QuotationSubmittedOut, status_code=201, dependencies=[Depends(form_rate_limit)],
             summary="Submit a custom packaging request (multipart: `data` JSON + optional files)")
def submit_quotation(
    db: DB, user: OptionalUser, request: Request,
    data: str = Form(..., description="JSON matching QuotationRequestIn"),
    logo: list[UploadFile] = File(default=[]),
    references: list[UploadFile] = File(default=[]),
):
    try:
        payload = QuotationRequestIn.model_validate(json.loads(data))
    except (ValidationError, json.JSONDecodeError) as exc:
        errors = exc.errors() if isinstance(exc, ValidationError) else [{"loc": ["data"], "msg": "invalid JSON"}]
        raise AppError("Invalid quotation request", "validation_error", 422, {"errors": [{"field": ".".join(map(str, e["loc"])), "message": e["msg"]} for e in errors]}) from None
    uploads = [(QuotationFileKind.logo, f) for f in logo if f.filename] + [(QuotationFileKind.reference, f) for f in references if f.filename]
    if len(uploads) > get_settings().max_files_per_quotation:
        raise AppError(f"Maximum {get_settings().max_files_per_quotation} files", "too_many_files", 422)

    q = Quotation(reference="TMP", access_token=random_token(24), user_id=user.id if user else None,
                  status=QuotationStatus.submitted, **payload.model_dump(mode="python"))
    q.email = q.email.lower()
    db.add(q)
    db.flush()
    q.reference = make_reference("DEV", q.id)
    saved: list[str] = []
    try:
        for kind, up in uploads:
            stored, size, ctype = files.save_quotation_file(up, q.reference)
            saved.append(stored)
            q.files.append(QuotationFile(kind=kind, original_name=(up.filename or "file")[:255], stored_path=stored, content_type=ctype, size_bytes=size))
    except AppError:
        # The request is rolled back: do not leave already written files behind.
        for path in saved:
            files.delete_stored(path)
        raise
    q.history.append(QuotationStatusHistory(from_status=None, to_status="submitted", note="Request submitted", changed_by_id=user.id if user else None))
    audit(db, user, "submit", "quotation", q.id, {"reference": q.reference}, request)
    db.commit()
    return {"reference": q.reference, "access_token": q.access_token, "status": q.status}


def _customer_quotation(db, reference: str, user, token: str | None) -> Quotation:
    q = _load(db, Quotation.reference == reference)
    if q is None:
        raise NotFound("Quotation")
    if user and (q.user_id == user.id or user.is_staff):
        return q
    if token and token == q.access_token:
        return q
    raise NotFound("Quotation")


@router.get("/quotations/{reference}", response_model=QuotationPublicOut, summary="Customer view (owner, or anyone with the access token)")
def view_quotation(reference: str, db: DB, user: OptionalUser, token: str | None = None):
    q = _customer_quotation(db, reference, user, token)
    if qs.refresh_expiry(q):
        db.commit()
    if q.status in (QuotationStatus.submitted, QuotationStatus.under_review, QuotationStatus.prepared):
        # offer is not visible to the customer until it is sent
        out = QuotationPublicOut.model_validate(q).model_dump()
        out.update(items=[], offer_subtotal=None, offer_shipping_fee=None, offer_total=None, lead_time_days=None, valid_until=None, offer_message=None)
        out["history"] = [h for h in out["history"] if h["to_status"] != "prepared"]
        return out
    return q


@router.post("/quotations/{reference}/accept", response_model=QuotationPublicOut)
def accept_quotation(reference: str, data: QuotationResponseIn, db: DB, user: OptionalUser, request: Request, token: str | None = None):
    q = _customer_quotation(db, reference, user, token)
    if user and user.is_staff and q.user_id != user.id and token != q.access_token:
        raise Forbidden("Customers answer their own offers")
    qs.customer_respond(q, True, user, data.note)
    audit(db, user, "accept", "quotation", q.id, None, request)
    db.commit()
    return q


@router.post("/quotations/{reference}/reject", response_model=QuotationPublicOut)
def reject_quotation(reference: str, data: QuotationResponseIn, db: DB, user: OptionalUser, request: Request, token: str | None = None):
    q = _customer_quotation(db, reference, user, token)
    if user and user.is_staff and q.user_id != user.id and token != q.access_token:
        raise Forbidden("Customers answer their own offers")
    qs.customer_respond(q, False, user, data.note)
    audit(db, user, "reject", "quotation", q.id, None, request)
    db.commit()
    return q


# ================= admin =================
admin = APIRouter(prefix="/admin/quotations", tags=["Admin · Quotations"])


@admin.get("", response_model=Page[QuotationListOut])
def admin_list(db: DB, user: StaffUser, status: list[QuotationStatus] | None = Query(default=None), q: str | None = None, page: int = 1, page_size: int = 25):
    stmt = select(Quotation).options(selectinload(Quotation.files)).order_by(Quotation.id.desc())
    if status:
        stmt = stmt.where(Quotation.status.in_(status))
    if q:
        like = f"%{q}%"
        stmt = stmt.where(or_(Quotation.reference.ilike(like), Quotation.contact_name.ilike(like), Quotation.email.ilike(like),
                              Quotation.company_name.ilike(like), Quotation.product_type.ilike(like)))
    res = paginate(db, stmt, page, page_size)
    res["items"] = [{**QuotationListOut.model_validate(x).model_dump(), "file_count": len(x.files)} for x in res["items"]]
    return res


def _admin_get(db, quotation_id: int) -> Quotation:
    q = _load(db, Quotation.id == quotation_id)
    if q is None:
        raise NotFound("Quotation")
    return q


@admin.get("/{quotation_id}", response_model=QuotationAdminOut)
def admin_get(quotation_id: int, db: DB, user: StaffUser):
    q = _admin_get(db, quotation_id)
    if qs.refresh_expiry(q):
        db.commit()
    return q


@admin.patch("/{quotation_id}", response_model=QuotationAdminOut)
@admin.put("/{quotation_id}", response_model=QuotationAdminOut)
def admin_update(quotation_id: int, data: QuotationAdminUpdate, db: DB, user: StaffUser, request: Request):
    q = _admin_get(db, quotation_id)
    if q.status in (QuotationStatus.converted,):
        raise AppError("Converted quotations are locked", "locked", 409)
    changes = apply_updates(q, data.model_dump(exclude_unset=True))
    qs.log_edit(q, user, {k: v for k, v in changes.items() if k != "internal_notes"})
    audit(db, user, "update", "quotation", q.id, changes, request)
    db.commit()
    return q


@admin.put("/{quotation_id}/offer", response_model=QuotationAdminOut, summary="Prepare / update the commercial offer")
def admin_offer(quotation_id: int, data: QuotationOfferIn, db: DB, user: StaffUser, request: Request):
    q = _admin_get(db, quotation_id)
    qs.prepare_offer(db, q, data, user)
    audit(db, user, "prepare_offer", "quotation", q.id, {"total": float(q.offer_total or 0)}, request)
    db.commit()
    return _admin_get(db, quotation_id)


@admin.post("/{quotation_id}/send", response_model=QuotationAdminOut, summary="Send the prepared offer to the customer")
def admin_send(quotation_id: int, db: DB, user: StaffUser, request: Request):
    q = _admin_get(db, quotation_id)
    qs.set_status(q, QuotationStatus.sent, user, "Offer sent to customer")
    audit(db, user, "send_offer", "quotation", q.id, None, request)
    db.commit()
    return q


@admin.post("/{quotation_id}/status", response_model=QuotationAdminOut)
def admin_status(quotation_id: int, data: QuotationStatusIn, db: DB, user: StaffUser, request: Request):
    q = _admin_get(db, quotation_id)
    if data.status == QuotationStatus.converted:
        raise AppError("Use the convert endpoint to create the order", "use_convert", 422)
    qs.set_status(q, data.status, user, data.note)
    audit(db, user, "status", "quotation", q.id, {"status": data.status.value}, request)
    db.commit()
    return q


@admin.post("/{quotation_id}/convert", response_model=OrderAdminOut, status_code=201, summary="Convert an accepted quotation into an order")
def admin_convert(quotation_id: int, db: DB, user: StaffUser, request: Request):
    q = _admin_get(db, quotation_id)
    order = qs.convert_to_order(db, q, user)
    audit(db, user, "convert", "quotation", q.id, {"order": order.reference}, request)
    db.commit()
    return order


@admin.get("/{quotation_id}/files/{file_id}", summary="Download a customer file (always as attachment)")
def admin_file(quotation_id: int, file_id: int, db: DB, user: StaffUser):
    from fastapi.responses import FileResponse

    f = get_or_404(db, QuotationFile, file_id, "File")
    if f.quotation_id != quotation_id:
        raise NotFound("File")
    path = files.absolute(f.stored_path)
    if not path.exists():
        raise NotFound("File")
    return FileResponse(path, filename=f.original_name, media_type="application/octet-stream",
                        headers={"X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox"})


@admin.delete("/{quotation_id}", status_code=204, summary="Archive-style delete: only rejected/expired requests can be removed")
def admin_delete(quotation_id: int, db: DB, user: StaffUser, request: Request):
    q = _admin_get(db, quotation_id)
    if q.status not in (QuotationStatus.rejected, QuotationStatus.expired):
        raise AppError("Only rejected or expired quotations can be deleted (history is protected)", "protected", 409)
    for f in q.files:
        files.delete_stored(f.stored_path)
    audit(db, user, "delete", "quotation", q.id, {"reference": q.reference}, request)
    db.delete(q)
    db.commit()
