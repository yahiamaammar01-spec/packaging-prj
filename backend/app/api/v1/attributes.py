from fastapi import APIRouter
from sqlalchemy import select

from app.core.errors import Conflict
from app.dependencies.auth import DB, StaffUser
from app.models import ProductAttribute
from app.repositories.base import apply_updates, get_or_404
from app.schemas.catalog import AttributeIn, AttributeOut, AttributeUpdate

router = APIRouter(prefix="/attributes", tags=["Product attributes"])


@router.get("", response_model=list[AttributeOut])
def list_attributes(db: DB):
    return db.scalars(select(ProductAttribute).order_by(ProductAttribute.sort_order, ProductAttribute.name)).all()


@router.get("/{attribute_id}", response_model=AttributeOut)
def get_attribute(attribute_id: int, db: DB):
    return get_or_404(db, ProductAttribute, attribute_id, "Attribute")


@router.post("", response_model=AttributeOut, status_code=201)
def create_attribute(data: AttributeIn, db: DB, user: StaffUser):
    if db.scalar(select(ProductAttribute.id).where(ProductAttribute.code == data.code)):
        raise Conflict(f"Attribute code '{data.code}' already exists")
    a = ProductAttribute(**data.model_dump())
    db.add(a)
    db.commit()
    return a


@router.put("/{attribute_id}", response_model=AttributeOut)
@router.patch("/{attribute_id}", response_model=AttributeOut)
def update_attribute(attribute_id: int, data: AttributeUpdate, db: DB, user: StaffUser):
    a = get_or_404(db, ProductAttribute, attribute_id, "Attribute")
    apply_updates(a, data.model_dump(exclude_unset=True))
    db.commit()
    return a


@router.delete("/{attribute_id}", status_code=204)
def delete_attribute(attribute_id: int, db: DB, user: StaffUser):
    db.delete(get_or_404(db, ProductAttribute, attribute_id, "Attribute"))
    db.commit()
