from datetime import UTC, datetime
from decimal import Decimal

from fastapi import APIRouter, File, Query, Request, UploadFile
from sqlalchemy import func, or_, select
from sqlalchemy.orm import selectinload

from app.core.errors import AppError, Conflict, NotFound
from app.dependencies.auth import DB, OptionalUser, StaffUser
from app.models import (
    OrderItem,
    PricingTier,
    Product,
    ProductAttribute,
    ProductAttributeValue,
    ProductCategory,
    ProductImage,
    ProductUnit,
    ProductVariant,
)
from app.models.enums import MovementReason, ProductStatus
from app.repositories.base import apply_sort, apply_updates, get_or_404, paginate, unique_slug
from app.utils.text import slugify
from app.schemas.catalog import (
    AttributeValueIn,
    AttributeValueOut,
    ImageOrderIn,
    ImageOut,
    ImageUpdate,
    ImageUrlIn,
    PriceQuoteOut,
    ProductAdminDetailOut,
    ProductAdminListOut,
    ProductCreate,
    ProductDetailOut,
    ProductListOut,
    ProductUpdate,
    TierIn,
    TierOut,
    UnitIn,
    UnitOut,
    UnitUpdate,
    VariantIn,
    VariantOut,
    VariantUpdate,
)
from app.schemas.common import Page
from app.services import files, inventory, pricing
from app.services.audit import audit

router = APIRouter(tags=["Products"])

SORTABLE = {"name", "retail_price", "created_at", "updated_at", "stock_quantity", "sku", "moq", "id"}
LIST_OPTIONS = (selectinload(Product.category), selectinload(Product.images), selectinload(Product.pricing_tiers))
DETAIL_OPTIONS = (
    selectinload(Product.category), selectinload(Product.subcategory), selectinload(Product.images),
    selectinload(Product.variants), selectinload(Product.units), selectinload(Product.pricing_tiers),
    selectinload(Product.attribute_values).selectinload(ProductAttributeValue.attribute),
)


def _list_item(p: Product, admin: bool = False) -> dict:
    schema = ProductAdminListOut if admin else ProductListOut
    d = schema.model_validate(p).model_dump()
    d["from_price"] = pricing.from_price(p)
    d["has_tiers"] = bool(p.pricing_tiers)
    return d


def _filtered(db, q, category, status_filter, featured, best_seller, new, in_stock, min_price, max_price, material, color, needs_review, low_stock):
    stmt = select(Product).options(*LIST_OPTIONS)
    if status_filter:
        stmt = stmt.where(Product.status.in_(status_filter))
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(Product.name.ilike(like), Product.sku.ilike(like), Product.short_description.ilike(like),
                              Product.search_keywords.ilike(like), Product.material.ilike(like), Product.internal_ref.ilike(like)))
    if category:
        cat = db.scalar(select(ProductCategory).where(ProductCategory.slug == category)) if not str(category).isdigit() else db.get(ProductCategory, int(category))
        if cat is None:
            raise NotFound("Category")
        ids = [cat.id] + [c.id for c in cat.children]
        stmt = stmt.where(or_(Product.category_id.in_(ids), Product.subcategory_id.in_(ids)))
    if featured is not None:
        stmt = stmt.where(Product.is_featured.is_(featured))
    if best_seller is not None:
        stmt = stmt.where(Product.is_best_seller.is_(best_seller))
    if new is not None:
        stmt = stmt.where(Product.is_new.is_(new))
    if in_stock:
        stmt = stmt.where(or_(Product.track_stock.is_(False), Product.stock_quantity > 0, Product.allow_backorder.is_(True)))
    if min_price is not None:
        stmt = stmt.where(Product.retail_price >= min_price)
    if max_price is not None:
        stmt = stmt.where(Product.retail_price <= max_price)
    if material:
        stmt = stmt.where(Product.material.ilike(f"%{material}%"))
    if color:
        stmt = stmt.where(Product.color.ilike(f"%{color}%"))
    if needs_review is not None:
        stmt = stmt.where(Product.needs_review.is_(needs_review))
    if low_stock:
        stmt = stmt.where(Product.track_stock.is_(True), Product.low_stock_threshold.is_not(None), Product.stock_quantity <= Product.low_stock_threshold)
    return stmt


# ================= public catalog =================
@router.get("/products", response_model=Page[ProductListOut], summary="Public catalog (active products)")
def list_products(
    db: DB,
    q: str | None = None,
    category: str | None = None,
    featured: bool | None = None,
    best_seller: bool | None = None,
    new: bool | None = None,
    in_stock: bool = False,
    min_price: Decimal | None = None,
    max_price: Decimal | None = None,
    material: str | None = None,
    color: str | None = None,
    sort: str | None = Query(default="-created_at"),
    page: int = 1,
    page_size: int = 24,
):
    stmt = _filtered(db, q, category, [ProductStatus.active], featured, best_seller, new, in_stock, min_price, max_price, material, color, None, False)
    stmt = apply_sort(stmt, Product, sort, SORTABLE, "-created_at")
    res = paginate(db, stmt, page, page_size)
    res["items"] = [_list_item(p) for p in res["items"]]
    return res


@router.get("/products/facets", summary="Filter values available in the active catalog")
def facets(db: DB, category: str | None = None):
    stmt = _filtered(db, None, category, [ProductStatus.active], None, None, None, False, None, None, None, None, None, False)
    products = db.scalars(stmt).all()
    prices = [p.retail_price for p in products if p.retail_price is not None]
    return {
        "materials": sorted({p.material for p in products if p.material}),
        "colors": sorted({p.color for p in products if p.color}),
        "min_price": float(min(prices)) if prices else None,
        "max_price": float(max(prices)) if prices else None,
        "count": len(products),
    }


def _load_product(db, id_or_slug: str) -> Product:
    cond = Product.id == int(id_or_slug) if id_or_slug.isdigit() else Product.slug == id_or_slug
    p = db.scalar(select(Product).where(cond).options(*DETAIL_OPTIONS))
    if p is None:
        raise NotFound("Product")
    return p


@router.get("/products/{id_or_slug}", response_model=ProductDetailOut)
def get_product(id_or_slug: str, db: DB, user: OptionalUser):
    p = _load_product(db, id_or_slug)
    if p.status != ProductStatus.active and not (user and user.is_staff):
        raise NotFound("Product")
    d = ProductDetailOut.model_validate(p).model_dump()
    d["variants"] = [v for v in d["variants"] if v["is_active"]]
    d["units"] = [u for u in d["units"] if u["is_active"]]
    return d


@router.get("/products/{product_id}/related", response_model=list[ProductListOut])
def related(product_id: int, db: DB, limit: int = 8):
    p = get_or_404(db, Product, product_id, "Product")
    stmt = select(Product).options(*LIST_OPTIONS).where(Product.status == ProductStatus.active, Product.id != p.id)
    if p.category_id:
        stmt = stmt.where(Product.category_id == p.category_id)
    return [_list_item(x) for x in db.scalars(stmt.order_by(Product.is_best_seller.desc(), Product.id.desc()).limit(min(limit, 20)))]


@router.get("/products/{product_id}/price", response_model=PriceQuoteOut, summary="Server-side price for a quantity (MOQ, tiers, B2B, negotiated)")
def price_quote(product_id: int, db: DB, user: OptionalUser, quantity: int = Query(ge=1, le=10_000_000), unit_id: int | None = None, variant_id: int | None = None):
    p = _load_product(db, str(product_id))
    q = pricing.quote(db, p, quantity, unit_id, variant_id, user, strict=False)
    return {k: v for k, v in q.__dict__.items() if k != "errors"}


# ================= admin =================
@router.get("/admin/products", response_model=Page[ProductAdminListOut], tags=["Admin · Products"])
def admin_list_products(
    db: DB, user: StaffUser,
    q: str | None = None, category: str | None = None, status: list[ProductStatus] | None = Query(default=None),
    featured: bool | None = None, needs_review: bool | None = None, low_stock: bool = False,
    sort: str | None = "-updated_at", page: int = 1, page_size: int = 25,
):
    statuses = status or [ProductStatus.draft, ProductStatus.active, ProductStatus.inactive]
    stmt = _filtered(db, q, category, statuses, featured, None, None, False, None, None, None, None, needs_review, low_stock)
    stmt = apply_sort(stmt, Product, sort, SORTABLE, "-updated_at")
    res = paginate(db, stmt, page, page_size)
    res["items"] = [_list_item(p, admin=True) for p in res["items"]]
    return res


@router.get("/admin/products/{product_id}", response_model=ProductAdminDetailOut, tags=["Admin · Products"])
def admin_get_product(product_id: int, db: DB, user: StaffUser):
    return _load_product(db, str(product_id))


def _validate_categories(db, category_id, subcategory_id):
    for cid in (category_id, subcategory_id):
        if cid is not None:
            get_or_404(db, ProductCategory, cid, "Category")


NAME_TODO = "Nom à compléter"
NOT_NULL_FIELDS = (
    "name", "sku", "moq", "order_step", "status", "base_unit_label", "dimension_unit", "thickness_unit", "weight_unit",
    "track_stock", "allow_backorder", "is_featured", "is_best_seller", "is_new", "is_customizable", "needs_review",
)


def _check_sku(db, sku: str, exclude_id: int | None = None):
    stmt = select(Product.id).where(Product.sku == sku)
    if exclude_id:
        stmt = stmt.where(Product.id != exclude_id)
    if db.scalar(stmt):
        raise Conflict(f"SKU '{sku}' is already used", "sku_taken")


def _auto_code(db, model, column, prefix: str) -> str:
    """Next free reference like PRD-000012 (used when the admin leaves the SKU empty)."""
    n = (db.scalar(select(func.max(model.id))) or 0) + 1
    while True:
        code = f"{prefix}-{n:06d}"
        if not db.scalar(select(model.id).where(column == code)):
            return code
        n += 1


def _sku_used(db, sku: str) -> bool:
    return bool(db.scalar(select(ProductVariant.id).where(ProductVariant.sku == sku)) or db.scalar(select(Product.id).where(Product.sku == sku)))


def _unit_values(u) -> dict:
    d = u.model_dump()
    label = d.get("label") or d.get("code") or "Unité"
    d["label"] = label
    d["code"] = slugify(d.get("code") or label, 30).replace("-", "_")
    return d


def _variant_values(db, v, product_sku: str, taken: set[str]) -> dict:
    d = v.model_dump(mode="python")
    if not d.get("sku"):
        n = 1
        while f"{product_sku}-V{n}" in taken or _sku_used(db, f"{product_sku}-V{n}"):
            n += 1
        d["sku"] = f"{product_sku}-V{n}"
    elif d["sku"] in taken or _sku_used(db, d["sku"]):
        raise Conflict(f"SKU '{d['sku']}' is already used", "sku_taken")
    d["name"] = d.get("name") or d["sku"]
    taken.add(d["sku"])
    return d


@router.post("/products", response_model=ProductAdminDetailOut, status_code=201, tags=["Admin · Products"])
def create_product(data: ProductCreate, db: DB, user: StaffUser, request: Request):
    """Nothing is mandatory: an empty SKU gets a generated reference, an empty name a neutral placeholder
    (flagged 'to review'), and a product without price shows 'price on request' and cannot be bought."""
    sku = data.sku or _auto_code(db, Product, Product.sku, "PRD")
    _check_sku(db, sku)
    _validate_categories(db, data.category_id, data.subcategory_id)
    base = data.model_dump(exclude={"pricing_tiers", "units", "variants", "attributes", "slug", "stock_quantity", "sku", "name"})
    p = Product(**base, sku=sku, name=data.name or f"Produit {sku}", stock_quantity=0)
    if not data.name:
        p.needs_review = True
        p.review_notes = p.review_notes or NAME_TODO
    p.slug = unique_slug(db, Product, data.slug or data.name or sku)
    for t in data.pricing_tiers or []:
        p.pricing_tiers.append(PricingTier(**t.model_dump()))
    codes: set[str] = set()
    for u in data.units or []:
        values = _unit_values(u)
        if values["code"] in codes:
            raise Conflict(f"Unit '{values['code']}' is listed twice", "unit_duplicate")
        codes.add(values["code"])
        p.units.append(ProductUnit(**values))
    taken: set[str] = set()
    for v in data.variants or []:
        p.variants.append(ProductVariant(**_variant_values(db, v, sku, taken)))
    db.add(p)
    db.flush()
    for a in data.attributes or []:
        get_or_404(db, ProductAttribute, a.attribute_id, "Attribute")
        db.add(ProductAttributeValue(product_id=p.id, attribute_id=a.attribute_id, value=a.value))
    if data.stock_quantity and not p.variants:
        inventory.move(db, p, data.stock_quantity, MovementReason.manual, note="Initial stock", user=user)
    elif p.variants:
        p.stock_quantity = sum(v.stock_quantity for v in p.variants)
    audit(db, user, "create", "product", p.id, {"sku": p.sku}, request)
    db.commit()
    return _load_product(db, str(p.id))


def _update_product(db, product_id: int, payload: dict, user, request) -> Product:
    p = get_or_404(db, Product, product_id, "Product")
    if "sku" in payload and payload["sku"]:
        _check_sku(db, payload["sku"], p.id)
    _validate_categories(db, payload.get("category_id"), payload.get("subcategory_id"))
    if payload.get("slug"):
        payload["slug"] = unique_slug(db, Product, payload["slug"], exclude_id=p.id)
    else:
        payload.pop("slug", None)
    # A blank value never erases what a product must always have: the current value is kept.
    for required in NOT_NULL_FIELDS:
        if required in payload and payload[required] is None:
            payload.pop(required)
    # The only open point was the missing name, and a real name is now given: clear the "to review" flag.
    named = payload.get("name") and payload["name"] != f"Produit {p.sku}"
    if named and p.review_notes == NAME_TODO and payload.get("review_notes", NAME_TODO) == NAME_TODO:
        payload["needs_review"] = False
        payload["review_notes"] = None
    new_status = payload.get("status", p.status)
    if new_status == ProductStatus.archived and p.archived_at is None:
        payload["archived_at"] = datetime.now(UTC)
    elif new_status != ProductStatus.archived:
        payload["archived_at"] = None
    stock = payload.pop("stock_quantity", None)
    changes = apply_updates(p, payload)
    if stock is not None:
        inventory.set_quantity(db, p, stock, reason=MovementReason.correction, note="Edited in product form", user=user)
    audit(db, user, "update", "product", p.id, changes, request)
    db.commit()
    return _load_product(db, str(p.id))


@router.put("/products/{product_id}", response_model=ProductAdminDetailOut, tags=["Admin · Products"])
def replace_product(product_id: int, data: ProductCreate, db: DB, user: StaffUser, request: Request):
    payload = data.model_dump(exclude={"pricing_tiers", "units", "variants", "attributes"})
    if "stock_quantity" not in data.model_fields_set:
        payload.pop("stock_quantity", None)  # never reset stock to the schema default
    return _update_product(db, product_id, payload, user, request)


@router.patch("/products/{product_id}", response_model=ProductAdminDetailOut, tags=["Admin · Products"])
def patch_product(product_id: int, data: ProductUpdate, db: DB, user: StaffUser, request: Request):
    return _update_product(db, product_id, data.model_dump(exclude_unset=True), user, request)


@router.delete("/products/{product_id}", status_code=204, tags=["Admin · Products"])
def delete_product(product_id: int, db: DB, user: StaffUser, request: Request, permanent: bool = False):
    """Archives by default (keeps order history intact). `permanent=true` only works for products never ordered."""
    p = get_or_404(db, Product, product_id, "Product")
    if permanent:
        if db.scalar(select(OrderItem.id).where(OrderItem.product_id == p.id).limit(1)):
            raise Conflict("This product appears in orders: archive it instead of deleting", "product_has_orders")
        for img in p.images:
            files.delete_stored(img.stored_path)
        audit(db, user, "delete", "product", p.id, {"sku": p.sku}, request)
        db.delete(p)
    else:
        p.status = ProductStatus.archived
        p.archived_at = datetime.now(UTC)
        audit(db, user, "archive", "product", p.id, {"sku": p.sku}, request)
    db.commit()


@router.post("/products/{product_id}/restore", response_model=ProductAdminDetailOut, tags=["Admin · Products"])
def restore_product(product_id: int, db: DB, user: StaffUser, request: Request):
    p = get_or_404(db, Product, product_id, "Product")
    p.status = ProductStatus.draft
    p.archived_at = None
    audit(db, user, "restore", "product", p.id, None, request)
    db.commit()
    return _load_product(db, str(p.id))


@router.post("/products/{product_id}/duplicate", response_model=ProductAdminDetailOut, status_code=201, tags=["Admin · Products"])
def duplicate_product(product_id: int, db: DB, user: StaffUser, request: Request):
    src = _load_product(db, str(product_id))
    n = 2
    while db.scalar(select(Product.id).where(Product.sku == f"{src.sku}-COPY{n if n > 2 else ''}")):
        n += 1
    sku = f"{src.sku}-COPY{n if n > 2 else ''}"
    cols = {c.key for c in Product.__table__.columns} - {"id", "sku", "slug", "created_at", "updated_at", "stock_quantity", "archived_at", "status"}
    p = Product(**{c: getattr(src, c) for c in cols}, sku=sku, slug=unique_slug(db, Product, f"{src.name}-copie"), status=ProductStatus.draft, stock_quantity=0)
    p.name = f"{src.name} (copie)"
    for t in src.pricing_tiers:
        p.pricing_tiers.append(PricingTier(price_group=t.price_group, min_quantity=t.min_quantity, max_quantity=t.max_quantity, unit_price=t.unit_price))
    for u in src.units:
        p.units.append(ProductUnit(code=u.code, label=u.label, units_per=u.units_per, is_default=u.is_default, is_active=u.is_active))
    db.add(p)
    db.flush()
    for av in src.attribute_values:
        db.add(ProductAttributeValue(product_id=p.id, attribute_id=av.attribute_id, value=av.value))
    audit(db, user, "duplicate", "product", p.id, {"from": src.id}, request)
    db.commit()
    return _load_product(db, str(p.id))


# ----- images -----
@router.get("/products/{product_id}/images", response_model=list[ImageOut], tags=["Admin · Products"])
def list_images(product_id: int, db: DB):
    return get_or_404(db, Product, product_id, "Product").images


@router.post("/products/{product_id}/images", response_model=list[ImageOut], status_code=201, tags=["Admin · Products"])
def upload_images(product_id: int, db: DB, user: StaffUser, request: Request, images: list[UploadFile] = File(...)):
    p = get_or_404(db, Product, product_id, "Product")
    if len(images) > 15 or len(p.images) + len(images) > 30:
        raise AppError("Too many images (max 30 per product, 15 per upload)", "too_many_files", 422)
    start = max((i.sort_order for i in p.images), default=-1) + 1
    for n, up in enumerate(images):
        url, stored = files.save_product_image(up)
        p.images.append(ProductImage(url=url, stored_path=stored, alt_text=p.name, sort_order=start + n, is_primary=not p.images and n == 0))
    audit(db, user, "upload_images", "product", p.id, {"count": len(images)}, request)
    db.commit()
    db.refresh(p)
    return p.images


@router.post("/products/{product_id}/images/url", response_model=ImageOut, status_code=201, tags=["Admin · Products"])
def add_image_url(product_id: int, data: ImageUrlIn, db: DB, user: StaffUser):
    p = get_or_404(db, Product, product_id, "Product")
    img = ProductImage(url=data.url, alt_text=data.alt_text or p.name, sort_order=len(p.images), is_primary=not p.images)
    p.images.append(img)
    db.commit()
    return img


def _own_image(db, product_id: int, image_id: int) -> ProductImage:
    img = db.get(ProductImage, image_id)
    if img is None or img.product_id != product_id:
        raise NotFound("Image")
    return img


@router.patch("/products/{product_id}/images/{image_id}", response_model=ImageOut, tags=["Admin · Products"])
def update_image(product_id: int, image_id: int, data: ImageUpdate, db: DB, user: StaffUser):
    img = _own_image(db, product_id, image_id)
    payload = data.model_dump(exclude_unset=True)
    if payload.get("is_primary"):
        for other in img.product.images:
            other.is_primary = False
    apply_updates(img, payload)
    db.commit()
    return img


@router.put("/products/{product_id}/images/{image_id}/file", response_model=ImageOut, tags=["Admin · Products"], summary="Replace an image file, keeping its position")
def replace_image(product_id: int, image_id: int, db: DB, user: StaffUser, image: UploadFile = File(...)):
    img = _own_image(db, product_id, image_id)
    url, stored = files.save_product_image(image)
    files.delete_stored(img.stored_path)
    img.url, img.stored_path = url, stored
    db.commit()
    return img


@router.put("/products/{product_id}/images/order", response_model=list[ImageOut], tags=["Admin · Products"])
def reorder_images(product_id: int, data: ImageOrderIn, db: DB, user: StaffUser):
    p = get_or_404(db, Product, product_id, "Product")
    by_id = {i.id: i for i in p.images}
    if set(data.image_ids) != set(by_id):
        raise AppError("Send every image id of the product exactly once", "invalid_order", 422)
    for pos, iid in enumerate(data.image_ids):
        by_id[iid].sort_order = pos
        by_id[iid].is_primary = pos == 0
    db.commit()
    db.refresh(p)
    return p.images


@router.delete("/products/{product_id}/images/{image_id}", status_code=204, tags=["Admin · Products"])
def delete_image(product_id: int, image_id: int, db: DB, user: StaffUser):
    img = _own_image(db, product_id, image_id)
    product = img.product
    was_primary = img.is_primary
    files.delete_stored(img.stored_path)
    db.delete(img)
    db.flush()
    if was_primary:
        rest = [i for i in product.images if i.id != image_id]
        if rest:
            rest[0].is_primary = True
    db.commit()


# ----- variants -----
@router.get("/products/{product_id}/variants", response_model=list[VariantOut], tags=["Admin · Products"])
def list_variants(product_id: int, db: DB, user: StaffUser):
    return get_or_404(db, Product, product_id, "Product").variants


def _variant_sku_free(db, sku: str, exclude: int | None = None):
    stmt = select(ProductVariant.id).where(ProductVariant.sku == sku)
    if exclude:
        stmt = stmt.where(ProductVariant.id != exclude)
    if db.scalar(stmt) or db.scalar(select(Product.id).where(Product.sku == sku)):
        raise Conflict(f"SKU '{sku}' is already used", "sku_taken")


@router.post("/products/{product_id}/variants", response_model=VariantOut, status_code=201, tags=["Admin · Products"])
def create_variant(product_id: int, data: VariantIn, db: DB, user: StaffUser):
    p = get_or_404(db, Product, product_id, "Product")
    values = _variant_values(db, data, p.sku, set())
    values.pop("stock_quantity", None)
    v = ProductVariant(**values, stock_quantity=0)
    p.variants.append(v)
    db.flush()
    if data.stock_quantity:
        inventory.move(db, p, data.stock_quantity, MovementReason.manual, variant=v, note="Initial variant stock", user=user)
    else:
        p.stock_quantity = sum(x.stock_quantity for x in p.variants)
    db.commit()
    return v


def _own_variant(db, product_id: int, variant_id: int) -> ProductVariant:
    v = db.get(ProductVariant, variant_id)
    if v is None or v.product_id != product_id:
        raise NotFound("Variant")
    return v


@router.patch("/products/{product_id}/variants/{variant_id}", response_model=VariantOut, tags=["Admin · Products"])
@router.put("/products/{product_id}/variants/{variant_id}", response_model=VariantOut, tags=["Admin · Products"])
def update_variant(product_id: int, variant_id: int, data: VariantUpdate, db: DB, user: StaffUser):
    v = _own_variant(db, product_id, variant_id)
    payload = data.model_dump(exclude_unset=True)
    for keep in ("sku", "name", "options", "sort_order", "is_active"):
        if keep in payload and payload[keep] is None:
            payload.pop(keep)
    if payload.get("sku"):
        _variant_sku_free(db, payload["sku"], v.id)
    stock = payload.pop("stock_quantity", None)
    apply_updates(v, payload)
    if stock is not None:
        inventory.set_quantity(db, v.product, stock, variant=v, reason=MovementReason.correction, user=user)
    db.commit()
    return v


@router.delete("/products/{product_id}/variants/{variant_id}", status_code=204, tags=["Admin · Products"])
def delete_variant(product_id: int, variant_id: int, db: DB, user: StaffUser):
    v = _own_variant(db, product_id, variant_id)
    if db.scalar(select(OrderItem.id).where(OrderItem.variant_id == v.id).limit(1)):
        v.is_active = False  # keep for order history
    else:
        product = v.product
        db.delete(v)
        db.flush()
        product.stock_quantity = sum(x.stock_quantity for x in product.variants if x.id != variant_id)
    db.commit()


# ----- pricing tiers -----
@router.get("/products/{product_id}/pricing-tiers", response_model=list[TierOut], tags=["Admin · Products"])
def list_tiers(product_id: int, db: DB):
    return get_or_404(db, Product, product_id, "Product").pricing_tiers


def _check_overlap(tiers: list[TierIn]):
    by_group: dict = {}
    for t in tiers:
        by_group.setdefault(t.price_group, []).append(t)
    for group, ts in by_group.items():
        ts = sorted(ts, key=lambda t: t.min_quantity)
        for a, b in zip(ts, ts[1:], strict=False):
            if a.max_quantity is None or a.max_quantity >= b.min_quantity:
                raise AppError(f"Tiers overlap in group '{group.value}' ({a.min_quantity}+ and {b.min_quantity}+). Set max quantities.", "tier_overlap", 422)


@router.put("/products/{product_id}/pricing-tiers", response_model=list[TierOut], tags=["Admin · Products"], summary="Replace all tiers at once")
def replace_tiers(product_id: int, tiers: list[TierIn], db: DB, user: StaffUser, request: Request):
    p = get_or_404(db, Product, product_id, "Product")
    # Allow open-ended tiers: fill max_quantity automatically from the next tier's min.
    ordered = sorted(tiers, key=lambda t: (t.price_group.value, t.min_quantity))
    for a, b in zip(ordered, ordered[1:], strict=False):
        if a.price_group == b.price_group and a.max_quantity is None:
            a.max_quantity = b.min_quantity - 1
    _check_overlap(ordered)
    p.pricing_tiers.clear()
    db.flush()
    for t in ordered:
        p.pricing_tiers.append(PricingTier(**t.model_dump()))
    audit(db, user, "replace_tiers", "product", p.id, {"tiers": [t.model_dump(mode="json") for t in ordered]}, request)
    db.commit()
    db.refresh(p)
    return p.pricing_tiers


@router.post("/products/{product_id}/pricing-tiers", response_model=TierOut, status_code=201, tags=["Admin · Products"])
def create_tier(product_id: int, data: TierIn, db: DB, user: StaffUser):
    p = get_or_404(db, Product, product_id, "Product")
    existing = [TierIn(price_group=t.price_group, min_quantity=t.min_quantity, max_quantity=t.max_quantity, unit_price=t.unit_price) for t in p.pricing_tiers]
    _check_overlap(existing + [data])
    t = PricingTier(**data.model_dump())
    p.pricing_tiers.append(t)
    db.commit()
    return t


@router.patch("/products/{product_id}/pricing-tiers/{tier_id}", response_model=TierOut, tags=["Admin · Products"])
@router.put("/products/{product_id}/pricing-tiers/{tier_id}", response_model=TierOut, tags=["Admin · Products"])
def update_tier(product_id: int, tier_id: int, data: TierIn, db: DB, user: StaffUser):
    t = db.get(PricingTier, tier_id)
    if t is None or t.product_id != product_id:
        raise NotFound("Pricing tier")
    others = [TierIn(price_group=o.price_group, min_quantity=o.min_quantity, max_quantity=o.max_quantity, unit_price=o.unit_price) for o in t.product.pricing_tiers if o.id != t.id]
    _check_overlap(others + [data])
    apply_updates(t, data.model_dump())
    db.commit()
    return t


@router.delete("/products/{product_id}/pricing-tiers/{tier_id}", status_code=204, tags=["Admin · Products"])
def delete_tier(product_id: int, tier_id: int, db: DB, user: StaffUser):
    t = db.get(PricingTier, tier_id)
    if t is None or t.product_id != product_id:
        raise NotFound("Pricing tier")
    db.delete(t)
    db.commit()


# ----- selling units -----
@router.get("/products/{product_id}/units", response_model=list[UnitOut], tags=["Admin · Products"])
def list_units(product_id: int, db: DB):
    return get_or_404(db, Product, product_id, "Product").units


@router.post("/products/{product_id}/units", response_model=UnitOut, status_code=201, tags=["Admin · Products"])
def create_unit(product_id: int, data: UnitIn, db: DB, user: StaffUser):
    p = get_or_404(db, Product, product_id, "Product")
    values = _unit_values(data)
    if any(u.code == values["code"] for u in p.units):
        raise Conflict(f"Unit '{values['code']}' already exists for this product", "unit_duplicate")
    if values["is_default"]:
        for u in p.units:
            u.is_default = False
    u = ProductUnit(**values)
    p.units.append(u)
    db.commit()
    return u


@router.patch("/products/{product_id}/units/{unit_id}", response_model=UnitOut, tags=["Admin · Products"])
@router.put("/products/{product_id}/units/{unit_id}", response_model=UnitOut, tags=["Admin · Products"])
def update_unit(product_id: int, unit_id: int, data: UnitUpdate, db: DB, user: StaffUser):
    u = db.get(ProductUnit, unit_id)
    if u is None or u.product_id != product_id:
        raise NotFound("Unit")
    payload = {k: v for k, v in data.model_dump(exclude_unset=True).items() if v is not None}
    if payload.get("is_default"):
        for other in u.product.units:
            other.is_default = False
    apply_updates(u, payload)
    db.commit()
    return u


@router.delete("/products/{product_id}/units/{unit_id}", status_code=204, tags=["Admin · Products"])
def delete_unit(product_id: int, unit_id: int, db: DB, user: StaffUser):
    u = db.get(ProductUnit, unit_id)
    if u is None or u.product_id != product_id:
        raise NotFound("Unit")
    db.delete(u)
    db.commit()


# ----- attribute values (specifications) -----
@router.get("/products/{product_id}/attributes", response_model=list[AttributeValueOut], tags=["Admin · Products"])
def list_attribute_values(product_id: int, db: DB):
    return _load_product(db, str(product_id)).attribute_values


@router.put("/products/{product_id}/attributes", response_model=list[AttributeValueOut], tags=["Admin · Products"], summary="Set the product's specifications")
def set_attribute_values(product_id: int, values: list[AttributeValueIn], db: DB, user: StaffUser, request: Request):
    p = _load_product(db, str(product_id))
    ids = [v.attribute_id for v in values]
    if len(ids) != len(set(ids)):
        raise AppError("Each attribute can appear only once", "duplicate_attribute", 422)
    for aid in ids:
        get_or_404(db, ProductAttribute, aid, "Attribute")
    p.attribute_values.clear()
    db.flush()
    for v in values:
        p.attribute_values.append(ProductAttributeValue(attribute_id=v.attribute_id, value=v.value))
    audit(db, user, "set_attributes", "product", p.id, {"count": len(values)}, request)
    db.commit()
    return _load_product(db, str(product_id)).attribute_values


@router.delete("/products/{product_id}/attributes/{attribute_id}", status_code=204, tags=["Admin · Products"])
def delete_attribute_value(product_id: int, attribute_id: int, db: DB, user: StaffUser):
    av = db.scalar(select(ProductAttributeValue).where(ProductAttributeValue.product_id == product_id, ProductAttributeValue.attribute_id == attribute_id))
    if av is None:
        raise NotFound("Attribute value")
    db.delete(av)
    db.commit()
