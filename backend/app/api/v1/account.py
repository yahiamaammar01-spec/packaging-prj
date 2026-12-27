from fastapi import APIRouter
from sqlalchemy import select, update
from sqlalchemy.orm import selectinload

from app.core.errors import AppError, NotFound
from app.dependencies.auth import DB, CurrentUser
from app.models import Address, BusinessProfile, Order, Quotation
from app.models.enums import AccountType, BusinessStatus, OrderStatus
from app.repositories.base import paginate
from app.schemas.commerce import OrderListOut, OrderOut
from app.schemas.common import Page
from app.schemas.quotation import QuotationListOut
from app.schemas.user import AddressIn, AddressOut, BusinessProfileIn, BusinessProfileOut
from app.services import orders as order_service

router = APIRouter(prefix="/account", tags=["Customer account"])


# ----- addresses (full CRUD) -----
@router.get("/addresses", response_model=list[AddressOut])
def list_addresses(user: CurrentUser, db: DB):
    return db.scalars(select(Address).where(Address.user_id == user.id).order_by(Address.is_default.desc(), Address.id)).all()


def _own_address(db, user, address_id: int) -> Address:
    a = db.get(Address, address_id)
    if a is None or a.user_id != user.id:
        raise NotFound("Address")
    return a


def _clear_default(db, user_id: int):
    db.execute(update(Address).where(Address.user_id == user_id).values(is_default=False))


@router.post("/addresses", response_model=AddressOut, status_code=201)
def create_address(data: AddressIn, user: CurrentUser, db: DB):
    count = len(db.scalars(select(Address.id).where(Address.user_id == user.id)).all())
    if count >= 20:
        raise AppError("Maximum 20 saved addresses", "too_many_addresses", 422)
    if data.is_default or count == 0:
        _clear_default(db, user.id)
    a = Address(user_id=user.id, **data.model_dump())
    a.is_default = data.is_default or count == 0
    db.add(a)
    db.commit()
    return a


@router.get("/addresses/{address_id}", response_model=AddressOut)
def get_address(address_id: int, user: CurrentUser, db: DB):
    return _own_address(db, user, address_id)


@router.put("/addresses/{address_id}", response_model=AddressOut)
def update_address(address_id: int, data: AddressIn, user: CurrentUser, db: DB):
    a = _own_address(db, user, address_id)
    if data.is_default:
        _clear_default(db, user.id)
    for k, v in data.model_dump().items():
        setattr(a, k, v)
    db.commit()
    return a


@router.delete("/addresses/{address_id}", status_code=204)
def delete_address(address_id: int, user: CurrentUser, db: DB):
    db.delete(_own_address(db, user, address_id))
    db.commit()


# ----- business profile -----
@router.get("/business-profile", response_model=BusinessProfileOut | None)
def get_business_profile(user: CurrentUser):
    return user.business_profile


@router.put("/business-profile", response_model=BusinessProfileOut)
def upsert_business_profile(data: BusinessProfileIn, user: CurrentUser, db: DB):
    """Create or update the company profile. Any change returns the profile to 'pending' for admin review."""
    bp = user.business_profile
    if bp is None:
        bp = BusinessProfile(user_id=user.id, **data.model_dump(mode="json"))
        db.add(bp)
    else:
        for k, v in data.model_dump(mode="json").items():
            setattr(bp, k, v)
        if bp.status == BusinessStatus.rejected or bp.status == BusinessStatus.approved and (data.tax_id != bp.tax_id):
            bp.status = BusinessStatus.pending
    user.account_type = AccountType.business
    db.commit()
    db.refresh(bp)
    return bp


# ----- orders & quotations of the signed-in customer -----
@router.get("/orders", response_model=Page[OrderListOut])
def my_orders(user: CurrentUser, db: DB, page: int = 1, page_size: int = 20):
    stmt = select(Order).where(Order.user_id == user.id).options(selectinload(Order.items)).order_by(Order.id.desc())
    res = paginate(db, stmt, page, page_size)
    res["items"] = [{**OrderListOut.model_validate(o).model_dump(), "item_count": len(o.items)} for o in res["items"]]
    return res


@router.get("/orders/{reference}", response_model=OrderOut)
def my_order(reference: str, user: CurrentUser, db: DB):
    o = db.scalar(select(Order).where(Order.reference == reference, Order.user_id == user.id))
    if o is None:
        raise NotFound("Order")
    return o


@router.post("/orders/{reference}/cancel", response_model=OrderOut)
def cancel_my_order(reference: str, user: CurrentUser, db: DB):
    o = db.scalar(select(Order).where(Order.reference == reference, Order.user_id == user.id))
    if o is None:
        raise NotFound("Order")
    if o.status != OrderStatus.pending:
        raise AppError("Only pending orders can be cancelled online. Please contact us.", "cannot_cancel", 409)
    order_service.change_status(db, o, OrderStatus.cancelled, user, "Cancelled by customer")
    db.commit()
    return o


@router.get("/quotations", response_model=Page[QuotationListOut])
def my_quotations(user: CurrentUser, db: DB, page: int = 1, page_size: int = 20):
    stmt = select(Quotation).where(Quotation.user_id == user.id).options(selectinload(Quotation.files)).order_by(Quotation.id.desc())
    res = paginate(db, stmt, page, page_size)
    res["items"] = [{**QuotationListOut.model_validate(q).model_dump(), "file_count": len(q.files)} for q in res["items"]]
    return res
