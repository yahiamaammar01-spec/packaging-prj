from fastapi import APIRouter
from sqlalchemy import select

from app.core.errors import Conflict
from app.dependencies.auth import DB, StaffUser
from app.models import ProductAttribute
from app.repositories.base import apply_updates, get_or_404
from app.schemas.catalog import AttributeIn, AttributeOut, AttributeUpdate
from app.utils.text import slugify

router = APIRouter(prefix="/attributes", tags=["Product attributes"])


@router.get("", response_model=list[AttributeOut])
def list_attributes(db: DB):
    return db.scalars(select(ProductAttribute).order_by(ProductAttribute.sort_order, ProductAttribute.name)).all()


@router.get("/{attribute_id}", response_model=AttributeOut)
def get_attribute(attribute_id: int, db: DB):
    return get_or_404(db, ProductAttribute, attribute_id, "Attribute")


@router.post("", response_model=AttributeOut, status_code=201)
def create_attribute(data: AttributeIn, db: DB, user: StaffUser):
    """Code and name are optional: each is derived from the other, or a neutral 'Attribut N' is used."""
    values = data.model_dump()
    explicit = bool(values.get("code"))
    name = values.get("name") or values.get("code")
    root = slugify(values.get("code") or name or "attribut", 70).replace("-", "_")
    code, n = root, 2
    while db.scalar(select(ProductAttribute.id).where(ProductAttribute.code == code)):
        if explicit:
            raise Conflict(f"Attribute code '{code}' already exists", "attribute_code_taken")
        code, n = f"{root}_{n}", n + 1
    values.update(code=code, name=name or code.replace("_", " ").capitalize())
    a = ProductAttribute(**values)
    db.add(a)
    db.commit()
    return a


@router.put("/{attribute_id}", response_model=AttributeOut)
@router.patch("/{attribute_id}", response_model=AttributeOut)
def update_attribute(attribute_id: int, data: AttributeUpdate, db: DB, user: StaffUser):
    a = get_or_404(db, ProductAttribute, attribute_id, "Attribute")
    payload = data.model_dump(exclude_unset=True)
    for keep in ("name", "data_type", "is_filterable", "sort_order"):  # blank keeps the current value
        if keep in payload and payload[keep] is None:
            payload.pop(keep)
    apply_updates(a, payload)
    db.commit()
    return a


@router.delete("/{attribute_id}", status_code=204)
def delete_attribute(attribute_id: int, db: DB, user: StaffUser):
    db.delete(get_or_404(db, ProductAttribute, attribute_id, "Attribute"))
    db.commit()
