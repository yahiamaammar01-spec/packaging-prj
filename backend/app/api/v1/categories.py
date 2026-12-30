from fastapi import APIRouter, Request
from sqlalchemy import func, select

from app.core.errors import AppError, NotFound
from app.dependencies.auth import DB, OptionalUser, StaffUser
from app.models import Product, ProductCategory
from app.models.enums import ProductStatus
from app.repositories.base import apply_updates, get_or_404, unique_slug
from app.schemas.catalog import CategoryCreate, CategoryOut, CategoryUpdate
from app.services.audit import audit

router = APIRouter(prefix="/categories", tags=["Categories"])


def _counts(db) -> dict[int, int]:
    rows = db.execute(
        select(Product.category_id, func.count()).where(Product.status == ProductStatus.active).group_by(Product.category_id)
    ).all()
    return {cid: n for cid, n in rows if cid is not None}


def _tree(cats: list[ProductCategory], counts: dict[int, int]) -> list[dict]:
    nodes = {
        c.id: {**CategoryOut.model_validate(c).model_dump(exclude={"children", "product_count"}), "product_count": counts.get(c.id, 0), "children": []}
        for c in cats
    }
    roots = []
    for c in sorted(cats, key=lambda c: (c.sort_order, c.name)):
        node = nodes[c.id]
        if c.parent_id and c.parent_id in nodes:
            nodes[c.parent_id]["children"].append(node)
            nodes[c.parent_id]["product_count"] += node["product_count"]
        else:
            roots.append(node)
    return roots


@router.get("", response_model=list[CategoryOut])
def list_categories(db: DB, user: OptionalUser, include_inactive: bool = False, flat: bool = False):
    stmt = select(ProductCategory).order_by(ProductCategory.sort_order, ProductCategory.name)
    if not (include_inactive and user and user.is_staff):
        stmt = stmt.where(ProductCategory.is_active.is_(True))
    cats = list(db.scalars(stmt))
    counts = _counts(db)
    if flat:
        return [{**CategoryOut.model_validate(c).model_dump(exclude={"children", "product_count"}), "product_count": counts.get(c.id, 0), "children": []} for c in cats]
    return _tree(cats, counts)


@router.get("/{id_or_slug}", response_model=CategoryOut)
def get_category(id_or_slug: str, db: DB, user: OptionalUser):
    stmt = select(ProductCategory).where(
        ProductCategory.id == int(id_or_slug) if id_or_slug.isdigit() else ProductCategory.slug == id_or_slug
    )
    c = db.scalar(stmt)
    if c is None or (not c.is_active and not (user and user.is_staff)):
        raise NotFound("Category")
    counts = _counts(db)
    children = [ch for ch in c.children if ch.is_active or (user and user.is_staff)]
    out = CategoryOut.model_validate(c).model_dump(exclude={"children", "product_count"})
    return {**out, "product_count": counts.get(c.id, 0) + sum(counts.get(ch.id, 0) for ch in children),
            "children": [{**CategoryOut.model_validate(ch).model_dump(exclude={"children", "product_count"}), "product_count": counts.get(ch.id, 0), "children": []} for ch in children]}


def _check_parent(db, parent_id: int | None, self_id: int | None = None):
    if parent_id is None:
        return
    parent = get_or_404(db, ProductCategory, parent_id, "Parent category")
    node = parent
    while node is not None:  # prevent cycles
        if self_id is not None and node.id == self_id:
            raise AppError("A category cannot be its own parent", "category_cycle", 422)
        node = node.parent


@router.post("", response_model=CategoryOut, status_code=201)
def create_category(data: CategoryCreate, db: DB, user: StaffUser, request: Request):
    """Nothing is mandatory: an empty name becomes 'Nouvelle catégorie' and the slug is always made unique."""
    _check_parent(db, data.parent_id)
    c = ProductCategory(**data.model_dump(exclude={"slug", "name"}), name=data.name or "Nouvelle catégorie")
    c.slug = unique_slug(db, ProductCategory, data.slug or c.name)
    db.add(c)
    db.flush()
    audit(db, user, "create", "category", c.id, {"name": c.name}, request)
    db.commit()
    return {**CategoryOut.model_validate(c).model_dump(exclude={"children"}), "children": []}


def _update(db, category_id: int, payload: dict, user, request):
    c = get_or_404(db, ProductCategory, category_id, "Category")
    if "parent_id" in payload:
        _check_parent(db, payload["parent_id"], c.id)
    if payload.get("slug"):
        payload["slug"] = unique_slug(db, ProductCategory, payload["slug"], exclude_id=c.id)
    else:
        payload.pop("slug", None)
    for keep in ("name", "sort_order", "is_active"):  # blank keeps the current value
        if keep in payload and payload[keep] is None:
            payload.pop(keep)
    changes = apply_updates(c, payload)
    audit(db, user, "update", "category", c.id, changes, request)
    db.commit()
    return {**CategoryOut.model_validate(c).model_dump(exclude={"children"}), "children": []}


@router.put("/{category_id}", response_model=CategoryOut)
def replace_category(category_id: int, data: CategoryCreate, db: DB, user: StaffUser, request: Request):
    return _update(db, category_id, data.model_dump(exclude_none=False), user, request)


@router.patch("/{category_id}", response_model=CategoryOut)
def patch_category(category_id: int, data: CategoryUpdate, db: DB, user: StaffUser, request: Request):
    return _update(db, category_id, data.model_dump(exclude_unset=True), user, request)


@router.delete("/{category_id}", status_code=204)
def delete_category(category_id: int, db: DB, user: StaffUser, request: Request, force: bool = False):
    """Deletes an empty category. A category that still holds products is deactivated instead (unless force moves them to no category)."""
    c = get_or_404(db, ProductCategory, category_id, "Category")
    used = db.scalar(select(func.count()).select_from(Product).where((Product.category_id == c.id) | (Product.subcategory_id == c.id)))
    if used and not force:
        c.is_active = False
        audit(db, user, "deactivate", "category", c.id, {"products": used}, request)
    else:
        for ch in c.children:
            ch.parent_id = c.parent_id
        audit(db, user, "delete", "category", c.id, {"name": c.name}, request)
        db.delete(c)
    db.commit()
