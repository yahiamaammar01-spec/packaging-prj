from datetime import UTC, datetime

from fastapi import APIRouter, Query, Request
from sqlalchemy import func, or_, select
from sqlalchemy.orm import selectinload

from app.core.errors import AppError, Conflict, NotFound
from app.core.security import hash_password
from app.dependencies.auth import DB, AdminUser, StaffUser
from app.models import Address, BusinessProfile, CustomerPricing, Order, Product, User
from app.models.enums import AccountType, BusinessStatus, OrderStatus, UserRole
from app.repositories.base import apply_sort, apply_updates, get_or_404, paginate
from app.schemas.commerce import CustomerPricingIn, CustomerPricingOut, CustomerPricingUpdate
from app.schemas.common import Page
from app.schemas.user import (
    AddressOut,
    BusinessProfileAdminOut,
    BusinessProfileIn,
    BusinessReviewIn,
    CustomerAdminOut,
    CustomerAdminUpdate,
    StaffCreateIn,
)
from app.services.audit import audit

router = APIRouter(prefix="/admin", tags=["Admin · Customers"])


def _stats(db, user_ids: list[int]) -> dict[int, tuple[int, float]]:
    if not user_ids:
        return {}
    rows = db.execute(
        select(Order.user_id, func.count(Order.id), func.coalesce(func.sum(Order.total), 0))
        .where(Order.user_id.in_(user_ids), Order.status != OrderStatus.cancelled)
        .group_by(Order.user_id)
    ).all()
    return {uid: (n, float(total)) for uid, n, total in rows}


def _out(u: User, stats: dict) -> dict:
    n, total = stats.get(u.id, (0, 0.0))
    return {**CustomerAdminOut.model_validate(u).model_dump(), "order_count": n, "total_spent": total}


@router.get("/customers", response_model=Page[CustomerAdminOut])
def list_customers(db: DB, user: StaffUser, q: str | None = None, account_type: AccountType | None = None,
                   business_status: BusinessStatus | None = None, role: UserRole | None = None, is_active: bool | None = None,
                   sort: str = "-created_at", page: int = 1, page_size: int = 25):
    stmt = select(User).options(selectinload(User.business_profile))
    if role:
        stmt = stmt.where(User.role == role)
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.outerjoin(BusinessProfile, BusinessProfile.user_id == User.id).where(
            or_(User.email.ilike(like), User.full_name.ilike(like), User.phone.ilike(like), BusinessProfile.company_name.ilike(like)))
    if account_type:
        stmt = stmt.where(User.account_type == account_type)
    if business_status:
        stmt = stmt.where(User.business_profile.has(BusinessProfile.status == business_status))
    if is_active is not None:
        stmt = stmt.where(User.is_active.is_(is_active))
    stmt = apply_sort(stmt, User, sort, {"id", "created_at", "full_name", "email", "last_login_at"}, "-created_at")
    res = paginate(db, stmt, page, page_size)
    stats = _stats(db, [u.id for u in res["items"]])
    res["items"] = [_out(u, stats) for u in res["items"]]
    return res


@router.post("/customers", response_model=CustomerAdminOut, status_code=201, summary="Create a customer or staff account")
def create_customer(data: StaffCreateIn, db: DB, admin: AdminUser, request: Request):
    email = str(data.email).lower()
    if db.scalar(select(User.id).where(func.lower(User.email) == email)):
        raise Conflict("Email already used", "email_taken")
    u = User(email=email, password_hash=hash_password(data.password), full_name=data.full_name, phone=data.phone, role=data.role, account_type=data.account_type)
    db.add(u)
    db.flush()
    audit(db, admin, "create", "user", u.id, {"role": data.role.value}, request)
    db.commit()
    return _out(u, {})


@router.get("/customers/{user_id}", response_model=CustomerAdminOut)
def get_customer(user_id: int, db: DB, user: StaffUser):
    u = get_or_404(db, User, user_id, "Customer")
    return _out(u, _stats(db, [u.id]))


@router.patch("/customers/{user_id}", response_model=CustomerAdminOut)
@router.put("/customers/{user_id}", response_model=CustomerAdminOut)
def update_customer(user_id: int, data: CustomerAdminUpdate, db: DB, user: StaffUser, request: Request):
    u = get_or_404(db, User, user_id, "Customer")
    payload = data.model_dump(exclude_unset=True)
    if "role" in payload and user.role != UserRole.admin:
        raise AppError("Only administrators can change roles", "forbidden", 403)
    if u.id == user.id and (payload.get("is_active") is False or payload.get("role") not in (None, UserRole.admin)):
        raise AppError("You cannot disable or demote your own account", "self_lockout", 409)
    if "email" in payload:
        payload["email"] = str(payload["email"]).lower()
        if db.scalar(select(User.id).where(func.lower(User.email) == payload["email"], User.id != u.id)):
            raise Conflict("Email already used", "email_taken")
    changes = apply_updates(u, payload)
    audit(db, user, "update", "user", u.id, changes, request)
    db.commit()
    return _out(u, _stats(db, [u.id]))


@router.delete("/customers/{user_id}", status_code=204, summary="Deactivates the account (orders and quotations are kept)")
def deactivate_customer(user_id: int, db: DB, admin: AdminUser, request: Request):
    u = get_or_404(db, User, user_id, "Customer")
    if u.id == admin.id:
        raise AppError("You cannot deactivate your own account", "self_lockout", 409)
    u.is_active = False
    audit(db, admin, "deactivate", "user", u.id, None, request)
    db.commit()


@router.get("/customers/{user_id}/addresses", response_model=list[AddressOut])
def customer_addresses(user_id: int, db: DB, user: StaffUser):
    return db.scalars(select(Address).where(Address.user_id == user_id)).all()


# ----- business profiles -----
@router.get("/business-profiles", response_model=Page[BusinessProfileAdminOut])
def list_business_profiles(db: DB, user: StaffUser, status: BusinessStatus | None = None, page: int = 1, page_size: int = 25):
    stmt = select(BusinessProfile).order_by(BusinessProfile.id.desc())
    if status:
        stmt = stmt.where(BusinessProfile.status == status)
    return paginate(db, stmt, page, page_size)


@router.put("/customers/{user_id}/business-profile", response_model=BusinessProfileAdminOut)
def upsert_customer_business_profile(user_id: int, data: BusinessProfileIn, db: DB, user: StaffUser, request: Request):
    u = get_or_404(db, User, user_id, "Customer")
    bp = u.business_profile
    if bp is None:
        bp = BusinessProfile(user_id=u.id, **data.model_dump(mode="json"))
        db.add(bp)
    else:
        apply_updates(bp, data.model_dump(mode="json"))
    u.account_type = AccountType.business
    audit(db, user, "upsert", "business_profile", u.id, None, request)
    db.commit()
    db.refresh(bp)
    return bp


@router.post("/business-profiles/{profile_id}/review", response_model=BusinessProfileAdminOut, summary="Approve or reject a business account")
def review_business(profile_id: int, data: BusinessReviewIn, db: DB, user: StaffUser, request: Request):
    bp = get_or_404(db, BusinessProfile, profile_id, "Business profile")
    bp.status = data.status
    bp.price_group = data.price_group
    bp.admin_notes = data.admin_notes
    bp.reviewed_at = datetime.now(UTC)
    bp.reviewed_by_id = user.id
    audit(db, user, "review", "business_profile", bp.id, {"status": data.status.value, "price_group": data.price_group.value}, request)
    db.commit()
    return bp


# ----- negotiated pricing -----
@router.get("/customer-pricing", response_model=list[CustomerPricingOut], tags=["Admin · Pricing"])
def list_customer_pricing(db: DB, user: StaffUser, user_id: int | None = Query(default=None), product_id: int | None = None):
    stmt = select(CustomerPricing).options(selectinload(CustomerPricing.product)).order_by(CustomerPricing.id.desc())
    if user_id:
        stmt = stmt.where(CustomerPricing.user_id == user_id)
    if product_id:
        stmt = stmt.where(CustomerPricing.product_id == product_id)
    return db.scalars(stmt.limit(500)).all()


@router.post("/customer-pricing", response_model=CustomerPricingOut, status_code=201, tags=["Admin · Pricing"])
def create_customer_pricing(data: CustomerPricingIn, db: DB, user: StaffUser, request: Request):
    get_or_404(db, User, data.user_id, "Customer")
    get_or_404(db, Product, data.product_id, "Product")
    cp = CustomerPricing(**data.model_dump())
    db.add(cp)
    db.flush()
    audit(db, user, "create", "customer_pricing", cp.id, data.model_dump(mode="json"), request)
    db.commit()
    db.refresh(cp)
    return cp


@router.get("/customer-pricing/{pricing_id}", response_model=CustomerPricingOut, tags=["Admin · Pricing"])
def get_customer_pricing(pricing_id: int, db: DB, user: StaffUser):
    return get_or_404(db, CustomerPricing, pricing_id, "Customer price")


@router.patch("/customer-pricing/{pricing_id}", response_model=CustomerPricingOut, tags=["Admin · Pricing"])
@router.put("/customer-pricing/{pricing_id}", response_model=CustomerPricingOut, tags=["Admin · Pricing"])
def update_customer_pricing(pricing_id: int, data: CustomerPricingUpdate, db: DB, user: StaffUser, request: Request):
    cp = get_or_404(db, CustomerPricing, pricing_id, "Customer price")
    payload = data.model_dump(exclude_unset=True)
    changes = apply_updates(cp, payload)
    if cp.unit_price is None and cp.discount_percent is None:
        raise AppError("Keep either a unit price or a discount", "price_or_discount", 422)
    audit(db, user, "update", "customer_pricing", cp.id, changes, request)
    db.commit()
    return cp


@router.delete("/customer-pricing/{pricing_id}", status_code=204, tags=["Admin · Pricing"])
def delete_customer_pricing(pricing_id: int, db: DB, user: StaffUser, request: Request):
    cp = db.get(CustomerPricing, pricing_id)
    if cp is None:
        raise NotFound("Customer price")
    audit(db, user, "delete", "customer_pricing", cp.id, None, request)
    db.delete(cp)
    db.commit()
