"""Product import (CSV / XLSX / JSON) with preview-then-confirm, and export (CSV / XLSX).

Rules:
  * Nothing is written during preview. The preview is stored in `import_jobs` and applied
    only when an admin confirms.
  * Existing products are matched by SKU. In update modes only columns that are present AND
    non-empty in the file are changed: an empty cell never blanks existing data.
  * Prices, stock, dimensions and materials are never invented. Rows missing a price are imported
    as *draft* with `needs_review=True` and a note saying what is missing.
"""

import csv
import io
import json
from datetime import UTC, datetime
from decimal import Decimal, InvalidOperation

from openpyxl import Workbook, load_workbook
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.core.errors import AppError
from app.models import ImportJob, PricingTier, Product, ProductCategory, User
from app.models.enums import ImportMode, ImportStatus, MovementReason, ProductStatus, TierGroup
from app.repositories.base import unique_slug
from app.services import inventory
from app.utils.text import normalize_header, slugify, strip_accents

# canonical field -> accepted header spellings (normalized: lowercase, no accents/spaces/punctuation)
SYNONYMS: dict[str, list[str]] = {
    "sku": ["sku", "ref", "reference", "refarticle", "codearticle", "code", "codeproduit", "article"],
    "name": ["name", "nom", "designation", "produit", "product", "libelle", "nomproduit", "productname", "titre", "title"],
    "category": ["category", "categorie", "famille", "rayon", "categoryname"],
    "subcategory": ["subcategory", "souscategorie", "sousfamille"],
    "internal_ref": ["internalref", "refinterne", "referenceinterne", "codeinterne"],
    "short_description": ["shortdescription", "descriptioncourte", "resume"],
    "description": ["description", "descriptionlongue", "details"],
    "material": ["material", "matiere", "materiau", "matériau"],
    "color": ["color", "colour", "couleur"],
    "packaging_type": ["packagingtype", "conditionnement", "typeemballage", "emballage"],
    "width": ["width", "largeur", "l", "largeurcm"],
    "height": ["height", "hauteur", "h", "hauteurcm"],
    "length": ["length", "longueur", "longueurcm", "profondeur"],
    "thickness": ["thickness", "epaisseur", "microns", "micron", "epaisseurmicrons"],
    "weight": ["weight", "poids", "poidskg"],
    "dimension_unit": ["dimensionunit", "unitedimension"],
    "base_unit_label": ["unit", "unite", "baseunit", "uniteDeVente".lower()],
    "moq": ["moq", "minimum", "qtemin", "quantiteminimum", "minimumcommande", "qteminimum", "minorder"],
    "stock_quantity": ["stock", "stockquantity", "quantite", "qte", "qtestock", "quantitestock", "enstock"],
    "low_stock_threshold": ["lowstock", "seuilalerte", "alertestock", "seuilstock"],
    "retail_price": ["retailprice", "price", "prix", "prixunitaire", "prixdetail", "prixttc", "prixvente", "pu", "prixtnd", "prixunitairetnd"],
    "wholesale_price": ["wholesaleprice", "prixgros", "prixengros", "prixrevendeur", "prixpro"],
    "discount_price": ["discountprice", "prixpromo", "promo", "prixremise", "saleprice"],
    "status": ["status", "statut", "etat"],
    "is_featured": ["featured", "isfeatured", "vedette", "misenavant"],
    "seo_title": ["seotitle", "titreseo", "metatitle"],
    "seo_description": ["seodescription", "descriptionseo", "metadescription"],
    "search_keywords": ["keywords", "motscles", "searchkeywords", "tags"],
    "tiers": ["tiers", "paliers", "prixdegressifs", "bulkpricing", "pricingtiers"],
}

NUMERIC = {"width", "height", "length", "thickness", "weight"}
MONEY = {"retail_price", "wholesale_price", "discount_price"}
INTEGER = {"moq", "stock_quantity", "low_stock_threshold"}
BOOL = {"is_featured"}
TEXT = {"name", "internal_ref", "short_description", "description", "material", "color", "packaging_type",
        "dimension_unit", "base_unit_label", "seo_title", "seo_description", "search_keywords"}
UPDATABLE = TEXT | NUMERIC | MONEY | INTEGER | BOOL | {"status"}

# Keyword hints used only to *suggest* a category when the file has none (never applied silently).
CATEGORY_HINTS = {
    "boites-carton": ["carton", "boite", "box", "caisse"],
    "sacs-papier": ["sac papier", "kraft", "paper bag"],
    "sacs-plastique": ["sac plastique", "sachet", "plastique", "poubelle"],
    "emballage-alimentaire": ["pizza", "alimentaire", "barquette", "food", "sandwich", "burger"],
    "gobelets-contenants": ["gobelet", "cup", "pot", "contenant", "bol", "couvercle"],
    "emballage-jetable": ["jetable", "couvert", "assiette", "serviette"],
    "film-etirable": ["film", "etirable", "stretch", "palette"],
    "accessoires-emballage": ["ruban", "adhesif", "scotch", "papier bulle", "bulle", "etiquette", "cerclage", "devidoir"],
}


# ---------- reading ----------
def read_rows(filename: str, data: bytes) -> tuple[list[str], list[dict], list[str]]:
    """Returns (headers, rows, sheet_notes)."""
    name = filename.lower()
    notes: list[str] = []
    if name.endswith(".csv"):
        text = _decode(data)
        try:
            dialect = csv.Sniffer().sniff(text[:4096], delimiters=",;\t")
        except csv.Error:
            dialect = csv.excel
        reader = csv.DictReader(io.StringIO(text), dialect=dialect)
        rows = [dict(r) for r in reader]
        return list(reader.fieldnames or []), rows, notes
    if name.endswith(".xlsx") or name.endswith(".xlsm"):
        wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
        best: tuple[list[str], list[dict]] | None = None
        for ws in wb.worksheets:
            values = [list(r) for r in ws.iter_rows(values_only=True) if any(c not in (None, "") for c in r)]
            if not values:
                notes.append(f"Sheet '{ws.title}': empty")
                continue
            headers = [str(h).strip() if h is not None else "" for h in values[0]]
            rows = [{headers[i]: row[i] for i in range(min(len(headers), len(row))) if headers[i]} for row in values[1:]]
            notes.append(f"Sheet '{ws.title}': {len(rows)} rows, columns: {', '.join(h for h in headers if h)}")
            score = len(_map_columns(headers))
            if best is None or score > len(_map_columns(best[0])):
                best = (headers, rows)
        if best is None:
            raise AppError("The workbook has no data", "empty_file", 422)
        if len(wb.worksheets) > 1:
            notes.append("Using the sheet whose columns best match product fields")
        return best[0], best[1], notes
    if name.endswith(".json"):
        payload = json.loads(_decode(data))
        if isinstance(payload, dict):
            payload = payload.get("products") or payload.get("items") or []
        if not isinstance(payload, list):
            raise AppError("JSON must be a list of products", "invalid_json", 422)
        headers = sorted({k for r in payload if isinstance(r, dict) for k in r})
        return headers, [r for r in payload if isinstance(r, dict)], notes
    raise AppError("Supported files: .csv, .xlsx, .json", "invalid_file_type", 415)


def _decode(data: bytes) -> str:
    for enc in ("utf-8-sig", "cp1252", "latin-1"):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    raise AppError("Cannot read file encoding", "invalid_encoding", 422)


def _map_columns(headers: list[str]) -> dict[str, str]:
    lookup = {syn: field for field, syns in SYNONYMS.items() for syn in syns}
    mapping: dict[str, str] = {}
    for h in headers:
        n = normalize_header(h)
        field = lookup.get(n)
        if field is None:
            # tolerate "prix unitaire ht (tnd)" etc.
            field = next((f for syn, f in lookup.items() if len(syn) > 3 and n.startswith(syn)), None)
        if field and field not in mapping.values():
            mapping[h] = field
    return mapping


# ---------- parsing ----------
def _clean(v):
    if v is None:
        return None
    if isinstance(v, str):
        v = v.strip()
        return v or None
    return v


def _decimal(v) -> Decimal:
    if isinstance(v, (int, float, Decimal)):
        return Decimal(str(v))
    s = str(v).replace(" ", "").replace(" ", "")
    for token in ("TND", "DT", "tnd", "dt", "cm", "mm", "kg", "µm", "um"):
        s = s.replace(token, "")
    if "," in s and "." in s:
        s = s.replace(".", "").replace(",", ".") if s.rfind(",") > s.rfind(".") else s.replace(",", "")
    else:
        s = s.replace(",", ".")
    return Decimal(s)


def _bool(v) -> bool:
    return str(v).strip().lower() in {"1", "true", "yes", "oui", "vrai", "x", "y", "o"}


def _parse_tiers(v) -> list[dict]:
    """'100:1.50; 500:1.25; 1000:1.05' (min_qty:unit_price)."""
    tiers = []
    for part in str(v).replace("|", ";").split(";"):
        part = part.strip()
        if not part:
            continue
        if ":" not in part:
            raise ValueError(f"tier '{part}' must look like 100:1.50")
        q, p = part.split(":", 1)
        tiers.append({"min_quantity": int(_decimal(q)), "unit_price": str(_decimal(p))})
    tiers.sort(key=lambda t: t["min_quantity"])
    return tiers


def _status(v) -> str:
    s = strip_accents(str(v)).lower()
    if s in {"active", "actif", "publie", "published", "1", "oui"}:
        return "active"
    if s in {"inactive", "inactif", "0", "non", "masque"}:
        return "inactive"
    if s in {"archived", "archive"}:
        return "archived"
    return "draft"


def _suggest_category(text: str) -> str | None:
    t = strip_accents(text).lower()
    for slug, words in CATEGORY_HINTS.items():
        if any(w in t for w in words):
            return slug
    return None


def build_preview(db: Session, filename: str, data: bytes, mode: ImportMode, user: User | None,
                  create_missing_categories: bool = False) -> ImportJob:
    headers, raw_rows, notes = read_rows(filename, data)
    mapping = _map_columns(headers)
    unmapped = [h for h in headers if h and h not in mapping]
    if "sku" not in mapping.values() and "name" not in mapping.values():
        raise AppError(
            "The file needs a SKU/Référence column or a Name/Désignation column",
            "missing_required_columns", 422, {"headers": headers, "mapping": mapping},
        )

    categories = db.scalars(select(ProductCategory)).all()
    cat_by_key = {}
    for c in categories:
        cat_by_key[normalize_header(c.name)] = c
        cat_by_key[normalize_header(c.slug)] = c
    existing = {p.sku.lower(): p for p in db.scalars(select(Product).options(selectinload(Product.pricing_tiers)))}

    seen: dict[str, int] = {}
    rows_out: list[dict] = []
    counts = {"create": 0, "update": 0, "unchanged": 0, "skip": 0, "error": 0, "needs_review": 0}

    for idx, raw in enumerate(raw_rows, start=2):  # row 1 = header
        values = {field: _clean(raw.get(h)) for h, field in mapping.items()}
        if all(v is None for v in values.values()):
            continue
        errors: list[str] = []
        warnings: list[str] = []
        parsed: dict = {}

        for field, v in values.items():
            if v is None:
                continue
            try:
                if field in MONEY or field in NUMERIC:
                    d = _decimal(v)
                    if d < 0:
                        raise ValueError("negative")
                    parsed[field] = str(d)
                elif field in INTEGER:
                    d = _decimal(v)
                    if d < 0 or d != d.to_integral_value():
                        raise ValueError("not a whole positive number")
                    parsed[field] = int(d)
                elif field in BOOL:
                    parsed[field] = _bool(v)
                elif field == "status":
                    parsed[field] = _status(v)
                elif field == "tiers":
                    parsed[field] = _parse_tiers(v)
                else:
                    parsed[field] = str(v)
            except (InvalidOperation, ValueError, TypeError) as exc:
                errors.append(f"{field}: invalid value '{v}' ({exc})" if str(exc) else f"{field}: invalid value '{v}'")

        sku = parsed.get("sku")
        if sku and sku.lower() in seen:
            errors.append(f"Duplicate SKU in file (also row {seen[sku.lower()]})")
        elif sku:
            seen[sku.lower()] = idx
        # Nothing is mandatory for a new product: a missing SKU is generated when applying, a missing name gets a
        # neutral placeholder; both are flagged "to review" (never presented as real data).
        missing_sku, missing_name = not sku, not parsed.get("name")
        if parsed.get("moq") == 0:
            errors.append("MOQ must be at least 1")
        if parsed.get("discount_price") and parsed.get("retail_price") and Decimal(parsed["discount_price"]) >= Decimal(parsed["retail_price"]):
            warnings.append("Promo price is not lower than retail price")
        if parsed.get("wholesale_price") and parsed.get("retail_price") and Decimal(parsed["wholesale_price"]) > Decimal(parsed["retail_price"]):
            warnings.append("Wholesale price is higher than retail price")

        # category resolution
        cat_suggestion = None
        if parsed.get("category"):
            cat = cat_by_key.get(normalize_header(parsed["category"]))
            if cat:
                parsed["category_id"] = cat.id
            elif create_missing_categories:
                warnings.append(f"Category '{parsed['category']}' will be created")
            else:
                errors.append(f"Unknown category '{parsed['category']}' (create it first or enable 'create missing categories')")
        else:
            cat_suggestion = _suggest_category(f"{parsed.get('name', '')} {parsed.get('material', '')}")
            if cat_suggestion:
                warnings.append(f"No category given — suggested: {cat_suggestion}")

        product = existing.get(sku.lower()) if sku else None
        action, changes = "create", {}
        review: list[str] = []
        if product is None:
            if mode == ImportMode.update_only:
                action = "skip"
                warnings.append("SKU missing (update only needs it)" if missing_sku else "SKU not found and mode is 'update only'")
            if missing_sku:
                review.append("SKU generated")
            if missing_name:
                review.append("name to complete")
            if "retail_price" not in parsed:
                review.append("retail price missing")
            if "stock_quantity" not in parsed:
                review.append("stock not given (0)")
            if not parsed.get("category_id") and not (parsed.get("category") and create_missing_categories):
                review.append("no category")
        else:
            if mode == ImportMode.create_only:
                action = "skip"
                warnings.append("SKU already exists and mode is 'create only'")
            else:
                for field in UPDATABLE | {"category_id"}:
                    if field in parsed:
                        old = getattr(product, field)
                        old_s = None if old is None else (old.value if hasattr(old, "value") else str(old) if isinstance(old, Decimal) else old)
                        new = parsed[field]
                        if field in MONEY | NUMERIC and old is not None:
                            same = Decimal(str(old)) == Decimal(new)
                        else:
                            same = old_s == new
                        if not same:
                            changes[field] = [old_s if not isinstance(old_s, Decimal) else str(old_s), new]
                if "tiers" in parsed:
                    old_t = [{"min_quantity": t.min_quantity, "unit_price": str(Decimal(t.unit_price).normalize())} for t in product.pricing_tiers if t.price_group == TierGroup.all]
                    new_t = [{"min_quantity": t["min_quantity"], "unit_price": str(Decimal(t["unit_price"]).normalize())} for t in parsed["tiers"]]
                    if old_t != new_t:
                        changes["tiers"] = [old_t, parsed["tiers"]]
                action = "update" if changes else "unchanged"
        if errors:
            action = "error"
        counts[action] += 1
        if review and action == "create":
            counts["needs_review"] += 1
        rows_out.append({
            "row": idx, "sku": sku, "name": parsed.get("name"), "action": action, "data": parsed,
            "product_id": product.id if product else None, "changes": changes, "errors": errors,
            "warnings": warnings, "needs_review": review, "suggested_category": cat_suggestion,
        })

    job = ImportJob(
        filename=filename[:255], mode=mode, status=ImportStatus.previewed,
        options={"create_missing_categories": create_missing_categories},
        column_mapping={"mapped": mapping, "unmapped": unmapped, "sheet_notes": notes},
        rows=rows_out, summary={**counts, "total_rows": len(rows_out)}, created_by_id=user.id if user else None,
    )
    db.add(job)
    db.flush()
    return job


def apply_job(db: Session, job: ImportJob, user: User, mode: ImportMode | None = None, row_numbers: list[int] | None = None) -> dict:
    if job.status != ImportStatus.previewed:
        raise AppError("This import was already applied or cancelled", "import_closed", 409)
    mode = mode or job.mode
    if mode == ImportMode.preview:
        raise AppError("Choose an import mode (create only, update only, or create and update) to apply", "mode_required", 422)
    create_missing = bool((job.options or {}).get("create_missing_categories"))
    wanted = set(row_numbers) if row_numbers else None
    created, updated, skipped, failed = [], [], [], []
    cats = {normalize_header(c.name): c for c in db.scalars(select(ProductCategory))}

    for r in job.rows or []:
        if wanted is not None and r["row"] not in wanted:
            continue
        action = r["action"]
        if action == "error":
            failed.append({"row": r["row"], "sku": r["sku"], "errors": r["errors"]})
            continue
        if action in ("skip", "unchanged"):
            skipped.append({"row": r["row"], "sku": r["sku"], "reason": action})
            continue
        if action == "create" and mode == ImportMode.update_only or action == "update" and mode == ImportMode.create_only:
            skipped.append({"row": r["row"], "sku": r["sku"], "reason": f"not allowed in mode {mode.value}"})
            continue
        data = dict(r["data"])
        if "category" in data and "category_id" not in data and create_missing:
            key = normalize_header(data["category"])
            cat = cats.get(key)
            if cat is None:
                cat = ProductCategory(name=data["category"], slug=unique_slug(db, ProductCategory, data["category"]))
                db.add(cat)
                db.flush()
                cats[key] = cat
            data["category_id"] = cat.id
        try:
            with db.begin_nested():
                if action == "create":
                    p = _create_product(db, data, r.get("needs_review") or [], user, job.id)
                    created.append({"row": r["row"], "sku": p.sku, "id": p.id})
                else:
                    p = db.get(Product, r["product_id"])
                    if p is None:
                        raise AppError("Product disappeared since preview", "stale_preview", 409)
                    _update_product(db, p, data, user, job.id)
                    updated.append({"row": r["row"], "sku": p.sku, "id": p.id, "fields": sorted(r["changes"].keys())})
        except Exception as exc:  # report and continue with the other rows
            failed.append({"row": r["row"], "sku": r["sku"], "errors": [getattr(exc, "message", str(exc))]})

    report = {"mode": mode.value, "created": created, "updated": updated, "skipped": skipped, "failed": failed,
              "counts": {"created": len(created), "updated": len(updated), "skipped": len(skipped), "failed": len(failed)}}
    job.status = ImportStatus.applied
    job.applied_at = datetime.now(UTC)
    job.report = report
    db.flush()
    return report


def _create_product(db: Session, d: dict, review: list[str], user: User, job_id: int) -> Product:
    has_price = "retail_price" in d
    status = d.get("status", "active" if has_price and not review else "draft")
    if not has_price and status == "active":
        status = "draft"
    sku = d.get("sku")
    if not sku:
        n = (db.scalar(select(func.max(Product.id))) or 0) + 1
        while db.scalar(select(Product.id).where(Product.sku == f"PRD-{n:06d}")):
            n += 1
        sku = f"PRD-{n:06d}"
    elif db.scalar(select(Product.id).where(Product.sku == sku)):
        raise AppError(f"SKU '{sku}' is already used", "sku_taken", 409)
    name = d.get("name") or f"Produit {sku}"
    d = {k: v for k, v in d.items() if k not in ("sku", "name")}
    p = Product(
        sku=sku, name=name, slug=unique_slug(db, Product, f"{name}-{sku}"),
        category_id=d.get("category_id"), status=ProductStatus(status),
        needs_review=bool(review), review_notes=("À vérifier : " + ", ".join(review)) if review else None,
        stock_quantity=0,
    )
    for f in UPDATABLE - {"status", "stock_quantity"}:
        if f in d:
            setattr(p, f, Decimal(d[f]) if f in MONEY | NUMERIC else d[f])
    db.add(p)
    db.flush()
    for t in d.get("tiers") or []:
        db.add(PricingTier(product_id=p.id, price_group=TierGroup.all, min_quantity=t["min_quantity"], unit_price=Decimal(t["unit_price"])))
    if d.get("stock_quantity"):
        inventory.move(db, p, int(d["stock_quantity"]), MovementReason.import_, reference=f"IMPORT-{job_id}", user=user)
    return p


def _update_product(db: Session, p: Product, d: dict, user: User, job_id: int) -> None:
    for f in (UPDATABLE - {"stock_quantity"}) | {"category_id"}:
        if f in d:
            v = d[f]
            if f in MONEY | NUMERIC:
                v = Decimal(v)
            elif f == "status":
                v = ProductStatus(v)
            setattr(p, f, v)
    if "stock_quantity" in d:
        inventory.set_quantity(db, p, int(d["stock_quantity"]), reason=MovementReason.import_, reference=f"IMPORT-{job_id}", user=user)
    if "tiers" in d:
        for t in [t for t in p.pricing_tiers if t.price_group == TierGroup.all]:
            db.delete(t)
        db.flush()
        for t in d["tiers"]:
            db.add(PricingTier(product_id=p.id, price_group=TierGroup.all, min_quantity=t["min_quantity"], unit_price=Decimal(t["unit_price"])))


# ---------- export ----------
EXPORT_COLUMNS = [
    ("sku", "SKU"), ("name", "Nom"), ("category", "Catégorie"), ("internal_ref", "Réf. interne"),
    ("short_description", "Description courte"), ("description", "Description"), ("material", "Matière"),
    ("color", "Couleur"), ("packaging_type", "Conditionnement"), ("width", "Largeur"), ("height", "Hauteur"),
    ("length", "Longueur"), ("thickness", "Épaisseur"), ("weight", "Poids"), ("base_unit_label", "Unité"),
    ("moq", "MOQ"), ("stock_quantity", "Stock"), ("low_stock_threshold", "Seuil alerte"),
    ("retail_price", "Prix détail"), ("wholesale_price", "Prix gros"), ("discount_price", "Prix promo"),
    ("tiers", "Paliers"), ("status", "Statut"), ("is_featured", "Vedette"), ("seo_title", "Titre SEO"),
    ("seo_description", "Description SEO"), ("search_keywords", "Mots clés"),
]


def _export_value(p: Product, field: str):
    if field == "category":
        return p.category.name if p.category else ""
    if field == "tiers":
        return "; ".join(f"{t.min_quantity}:{t.unit_price}" for t in p.pricing_tiers if t.price_group == TierGroup.all)
    v = getattr(p, field)
    if v is None:
        return ""
    if hasattr(v, "value"):
        return v.value
    if isinstance(v, bool):
        return "oui" if v else "non"
    if isinstance(v, Decimal):
        return float(v)
    return v


def export_products(products: list[Product], fmt: str) -> tuple[bytes, str, str]:
    rows = [[_export_value(p, f) for f, _ in EXPORT_COLUMNS] for p in products]
    headers = [h for _, h in EXPORT_COLUMNS]
    stamp = datetime.now(UTC).strftime("%Y%m%d-%H%M")
    if fmt == "xlsx":
        wb = Workbook()
        ws = wb.active
        ws.title = "Produits"
        ws.append(headers)
        for r in rows:
            ws.append(r)
        ws.freeze_panes = "A2"
        buf = io.BytesIO()
        wb.save(buf)
        return buf.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", f"produits-{stamp}.xlsx"
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";")
    w.writerow(headers)
    w.writerows(rows)
    return buf.getvalue().encode("utf-8-sig"), "text/csv; charset=utf-8", f"produits-{stamp}.csv"


def template(fmt: str) -> tuple[bytes, str, str]:
    headers = [h for _, h in EXPORT_COLUMNS]
    example = ["BOX-PIZZA-30", "Boîte à pizza en carton 30 cm", "Emballage alimentaire", "", "", "", "Carton", "Kraft", "",
               "30", "30", "4", "", "", "unité", "100", "", "", "", "", "", "100:0.900; 500:0.800", "draft", "non", "", "", ""]
    if fmt == "xlsx":
        wb = Workbook()
        ws = wb.active
        ws.title = "Produits"
        ws.append(headers)
        ws.append(example)
        ws2 = wb.create_sheet("Aide")
        ws2.append(["Colonne", "Explication"])
        for line in [
            ("SKU", "Obligatoire. Identifiant unique, sert à retrouver un produit existant."),
            ("Nom", "Obligatoire."),
            ("Catégorie", "Nom exact d'une catégorie existante (ou cocher 'créer les catégories manquantes')."),
            ("Prix", "Laisser vide si inconnu : le produit sera créé en brouillon 'à vérifier'. Ne pas inventer."),
            ("Paliers", "Prix dégressifs: quantité_min:prix séparés par ';'  ex. 100:1.50; 500:1.25"),
            ("Statut", "draft / active / inactive"),
        ]:
            ws2.append(list(line))
        buf = io.BytesIO()
        wb.save(buf)
        return buf.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "modele-import-produits.xlsx"
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";")
    w.writerow(headers)
    w.writerow(example)
    return buf.getvalue().encode("utf-8-sig"), "text/csv; charset=utf-8", "modele-import-produits.csv"


__all__ = ["build_preview", "apply_job", "export_products", "template", "slugify"]
