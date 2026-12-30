"""Generic data-access helpers shared by all routers: pagination, sorting, get-or-404, unique slugs."""

import math
from typing import Any, TypeVar

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from app.core.errors import AppError, NotFound
from app.utils.text import slugify

M = TypeVar("M")


def get_or_404(db: Session, model: type[M], obj_id: Any, what: str | None = None) -> M:
    obj = db.get(model, obj_id)
    if obj is None:
        raise NotFound(what or model.__name__)
    return obj


def apply_sort(stmt: Select, model: Any, sort: str | None, allowed: set[str], default: str = "-id") -> Select:
    sort = sort or default
    desc = sort.startswith("-")
    field = sort.lstrip("-+")
    if field not in allowed:
        raise AppError(f"Cannot sort by '{field}'. Allowed: {', '.join(sorted(allowed))}", "invalid_sort", 400)
    col = getattr(model, field)
    return stmt.order_by(col.desc() if desc else col.asc(), model.id.desc() if desc else model.id.asc())


def paginate(db: Session, stmt: Select, page: int, page_size: int, scalars: bool = True) -> dict:
    page = max(page, 1)
    page_size = min(max(page_size, 1), 200)
    total = db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0
    result = db.execute(stmt.offset((page - 1) * page_size).limit(page_size))
    items = list(result.scalars().unique().all() if scalars else result.all())
    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
        "pages": max(1, math.ceil(total / page_size)) if total else 1,
    }


def unique_slug(db: Session, model: Any, base: str, exclude_id: int | None = None, max_length: int = 200) -> str:
    root = slugify(base, max_length - 6)
    candidate, n = root, 2
    while True:
        stmt = select(model.id).where(model.slug == candidate)
        if exclude_id is not None:
            stmt = stmt.where(model.id != exclude_id)
        if db.scalar(stmt) is None:
            return candidate
        candidate = f"{root}-{n}"
        n += 1


def apply_updates(obj: Any, data: dict) -> dict:
    """Set attributes from a dict; returns {field: [old, new]} for audit trails."""
    changes = {}
    for k, v in data.items():
        old = getattr(obj, k)
        if old != v:
            changes[k] = [_jsonable(old), _jsonable(v)]
            setattr(obj, k, v)
    return changes


def _jsonable(v: Any) -> Any:
    if v is None or isinstance(v, (bool, int, float, str, list, dict)):
        return v
    if hasattr(v, "value"):
        return v.value
    return str(v)
