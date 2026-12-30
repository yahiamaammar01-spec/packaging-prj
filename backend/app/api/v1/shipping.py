from fastapi import APIRouter, Request
from sqlalchemy import select

from app.core.errors import Conflict
from app.dependencies.auth import DB, OptionalUser, StaffUser
from app.models import Order, ShippingMethod
from app.repositories.base import apply_updates, get_or_404
from app.schemas.commerce import ShippingMethodIn, ShippingMethodOut, ShippingMethodUpdate
from app.services.audit import audit

router = APIRouter(prefix="/shipping-methods", tags=["Shipping methods"])


@router.get("", response_model=list[ShippingMethodOut])
def list_methods(db: DB, user: OptionalUser, include_inactive: bool = False):
    stmt = select(ShippingMethod).order_by(ShippingMethod.sort_order, ShippingMethod.id)
    if not (include_inactive and user and user.is_staff):
        stmt = stmt.where(ShippingMethod.is_active.is_(True))
    return db.scalars(stmt).all()


@router.get("/{method_id}", response_model=ShippingMethodOut)
def get_method(method_id: int, db: DB):
    return get_or_404(db, ShippingMethod, method_id, "Shipping method")


@router.post("", response_model=ShippingMethodOut, status_code=201)
def create_method(data: ShippingMethodIn, db: DB, user: StaffUser, request: Request):
    if db.scalar(select(ShippingMethod.id).where(ShippingMethod.code == data.code)):
        raise Conflict(f"Code '{data.code}' already exists")
    m = ShippingMethod(**data.model_dump())
    db.add(m)
    db.flush()
    audit(db, user, "create", "shipping_method", m.id, data.model_dump(mode="json"), request)
    db.commit()
    return m


@router.put("/{method_id}", response_model=ShippingMethodOut)
@router.patch("/{method_id}", response_model=ShippingMethodOut)
def update_method(method_id: int, data: ShippingMethodUpdate, db: DB, user: StaffUser, request: Request):
    m = get_or_404(db, ShippingMethod, method_id, "Shipping method")
    changes = apply_updates(m, data.model_dump(exclude_unset=True))
    audit(db, user, "update", "shipping_method", m.id, changes, request)
    db.commit()
    return m


@router.delete("/{method_id}", status_code=204)
def delete_method(method_id: int, db: DB, user: StaffUser, request: Request):
    m = get_or_404(db, ShippingMethod, method_id, "Shipping method")
    if db.scalar(select(Order.id).where(Order.shipping_method_id == m.id).limit(1)):
        m.is_active = False  # used by past orders: deactivate only
    else:
        db.delete(m)
    audit(db, user, "delete", "shipping_method", method_id, None, request)
    db.commit()
