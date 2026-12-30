import io

from openpyxl import Workbook, load_workbook
from PIL import Image

from tests.conftest import API, checkout_payload


def _jpg() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (40, 40), (200, 200, 200)).save(buf, "JPEG")
    return buf.getvalue()


def test_admin_product_lifecycle(client, admin, customer):
    cats = client.get(f"{API}/categories").json()
    cat = next(c for c in cats if c["slug"] == "sacs-papier")
    r = client.post(f"{API}/products", headers=admin, json={
        "name": "Sac kraft fond plat 32x42", "sku": "SAC-KRAFT-3242", "category_id": cat["id"], "material": "Papier kraft",
        "width": 32, "height": 42, "moq": 200, "retail_price": "0.700", "stock_quantity": 5000, "status": "draft",
        "pricing_tiers": [{"min_quantity": 200, "max_quantity": 999, "unit_price": "0.700"}, {"min_quantity": 1000, "unit_price": "0.600"}],
        "units": [{"code": "unit", "label": "sac", "units_per": 1, "is_default": True}, {"code": "carton", "label": "Carton de 250", "units_per": 250}],
    })
    assert r.status_code == 201, r.text
    p = r.json()
    assert p["stock_quantity"] == 5000 and len(p["pricing_tiers"]) == 2

    # draft is invisible publicly
    assert client.get(f"{API}/products/{p['slug']}").status_code == 404
    assert client.post(f"{API}/products", headers=admin, json={"name": "Dup", "sku": "SAC-KRAFT-3242"}).status_code == 409

    imgs = client.post(f"{API}/products/{p['id']}/images", headers=admin, files=[("images", ("a.jpg", _jpg(), "image/jpeg")), ("images", ("b.jpg", _jpg(), "image/jpeg"))])
    assert imgs.status_code == 201 and len(imgs.json()) == 2 and imgs.json()[0]["is_primary"]
    order = [i["id"] for i in reversed(imgs.json())]
    re = client.put(f"{API}/products/{p['id']}/images/order", headers=admin, json={"image_ids": order}).json()
    assert re[0]["id"] == order[0] and re[0]["is_primary"]
    served = client.get(re[0]["url"])
    assert served.status_code == 200

    r = client.patch(f"{API}/products/{p['id']}", headers=admin, json={"status": "active", "is_featured": True})
    assert r.status_code == 200
    pub = client.get(f"{API}/products/{p['slug']}").json()
    assert pub["moq"] == 200 and len(pub["images"]) == 2 and "wholesale_price" not in pub
    listed = client.get(f"{API}/products", params={"category": "sacs-papier", "q": "fond plat"}).json()
    assert listed["total"] == 1 and listed["items"][0]["from_price"] == 0.6

    # carton unit -> 4 cartons = 1000 sacs -> tier 0.600
    carton = next(u for u in pub["units"] if u["code"] == "carton")
    client.post(f"{API}/cart/items", headers=customer, json={"product_id": p["id"], "quantity": 4, "unit_id": carton["id"]})
    client.post(f"{API}/orders", headers=customer, json=checkout_payload(client))
    # product in an order: permanent delete refused, archive works
    assert client.delete(f"{API}/products/{p['id']}", params={"permanent": True}, headers=admin).status_code == 409
    assert client.delete(f"{API}/products/{p['id']}", headers=admin).status_code == 204
    assert client.get(f"{API}/products/{p['slug']}").status_code == 404
    moves = client.get(f"{API}/admin/inventory/movements", params={"product_id": p["id"]}, headers=admin).json()
    assert [m["change"] for m in moves["items"]] == [-1000, 5000]


def test_category_crud(client, admin):
    r = client.post(f"{API}/categories", headers=admin, json={"name": "Boîtes cadeaux"})
    assert r.status_code == 201 and r.json()["slug"] == "boites-cadeaux"
    cid = r.json()["id"]
    assert client.patch(f"{API}/categories/{cid}", headers=admin, json={"description": "Pour boutiques"}).json()["description"] == "Pour boutiques"
    assert client.patch(f"{API}/categories/{cid}", headers=admin, json={"parent_id": cid}).status_code == 422
    assert client.delete(f"{API}/categories/{cid}", headers=admin).status_code == 204
    assert client.get(f"{API}/categories/{cid}").status_code == 404


def _xlsx(rows) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.append(["Référence", "Désignation", "Catégorie", "Matière", "Prix unitaire", "Prix gros", "Stock", "MOQ", "Paliers"])
    for r in rows:
        ws.append(r)
    other = wb.create_sheet("Notes")
    other.append(["commentaire"])
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def test_excel_import_preview_confirm_and_no_blank_overwrite(client, admin):
    data = _xlsx([
        ["NEW-001", "Barquette aluminium 1 L", "Emballage alimentaire", "Aluminium", "0,850", "", 1200, 100, "100:0.85; 1000:0.75"],
        ["NEW-002", "Sachet zip 10x15", "", "", "", "", "", "", ""],                     # no price -> draft + review
        ["DEMO-ADH-48", "Ruban adhésif marron 48 mm × 100 m", "", "", "3.100", "", "", "", ""],  # update price only
        ["NEW-001", "Doublon", "", "", "1", "", "", "", ""],                             # duplicate
        ["NEW-003", "Bad price", "", "", "abc", "", "", "", ""],                         # invalid
        ["NEW-004", "Unknown cat", "Catégorie inconnue", "", "1", "", "", "", ""],
    ])
    r = client.post(f"{API}/admin/import/preview", headers=admin, data={"mode": "upsert"},
                    files={"file": ("catalogue.xlsx", data, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")})
    assert r.status_code == 201, r.text
    job = r.json()
    s = job["summary"]
    assert s["create"] == 2 and s["update"] == 1 and s["error"] == 3 and s["needs_review"] == 1
    upd = next(x for x in job["rows"] if x["sku"] == "DEMO-ADH-48")
    assert list(upd["changes"]) == ["retail_price"]
    assert client.get(f"{API}/admin/products", params={"q": "NEW-001"}, headers=admin).json()["total"] == 0  # preview writes nothing

    assert client.post(f"{API}/admin/import/{job['id']}/apply", headers=admin, json={}).status_code == 422  # confirm required
    r = client.post(f"{API}/admin/import/{job['id']}/apply", headers=admin, json={"confirm": True})
    assert r.status_code == 200, r.text
    rep = r.json()["report"]["counts"]
    assert rep == {"created": 2, "updated": 1, "skipped": 0, "failed": 3}

    items = client.get(f"{API}/admin/products", params={"q": "NEW-00"}, headers=admin).json()["items"]
    new1 = next(i for i in items if i["sku"] == "NEW-001")
    new2 = next(i for i in items if i["sku"] == "NEW-002")
    assert new1["retail_price"] == 0.85 and new1["stock_quantity"] == 1200 and new1["status"] == "active" and new1["has_tiers"]
    assert new2["status"] == "draft" and new2["needs_review"] and new2["retail_price"] is None

    adh = client.get(f"{API}/products/demo-adh-48").json()
    assert adh["retail_price"] == 3.1 and adh["material"] == "Polypropylène"  # blank cell did not erase material
    assert client.post(f"{API}/admin/import/{job['id']}/apply", headers=admin, json={"confirm": True}).status_code == 409

    exp = client.get(f"{API}/admin/products-export", params={"format": "xlsx"}, headers=admin)
    ws = load_workbook(io.BytesIO(exp.content)).active
    skus = {row[0] for row in ws.iter_rows(min_row=2, values_only=True)}
    assert {"NEW-001", "NEW-002", "DEMO-ADH-48"} <= skus


def test_import_rows_without_sku_or_name_are_created_for_review(client, admin):
    csv = "sku;name;prix\n;Etiquette ronde 40 mm;0.030\nNOSKU-NAME;;1.000\n".encode("utf-8")
    job = client.post(f"{API}/admin/import/preview", headers=admin, data={"mode": "upsert"}, files={"file": ("p.csv", csv, "text/csv")}).json()
    assert job["summary"]["create"] == 2 and job["summary"]["error"] == 0 and job["summary"]["needs_review"] == 2
    rep = client.post(f"{API}/admin/import/{job['id']}/apply", headers=admin, json={"confirm": True}).json()["report"]
    assert rep["counts"]["created"] == 2, rep
    items = client.get(f"{API}/admin/products", params={"q": "Etiquette ronde"}, headers=admin).json()["items"]
    assert items[0]["sku"].startswith("PRD-") and items[0]["needs_review"] and items[0]["status"] == "draft"
    named = client.get(f"{API}/admin/products", params={"q": "NOSKU-NAME"}, headers=admin).json()["items"][0]
    assert named["name"] == "Produit NOSKU-NAME" and named["needs_review"]


def test_csv_import_create_only_skips_existing(client, admin):
    csv = "sku;name;prix;stock\nDEMO-ADH-48;Ruban;9.999;1\nCSV-1;Etiquette 50x30;0.020;10000\n".encode("utf-8")
    job = client.post(f"{API}/admin/import/preview", headers=admin, data={"mode": "create_only"}, files={"file": ("p.csv", csv, "text/csv")}).json()
    assert job["summary"]["create"] == 1 and job["summary"]["skip"] == 1
    client.post(f"{API}/admin/import/{job['id']}/apply", headers=admin, json={"confirm": True})
    assert client.get(f"{API}/products/demo-adh-48").json()["retail_price"] == 2.9
