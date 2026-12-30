"""Nothing is mandatory when the admin adds a product, a category, a variant, a unit or an attribute."""

from tests.conftest import API


def test_empty_product_is_created_as_draft_with_generated_reference(client, admin):
    r = client.post(f"{API}/products", json={}, headers=admin)
    assert r.status_code == 201, r.text
    p = r.json()
    assert p["sku"].startswith("PRD-")
    assert p["name"] == f"Produit {p['sku']}"
    assert p["status"] == "draft"
    assert p["needs_review"] is True  # placeholder name is flagged, never presented as real data
    assert p["moq"] == 1 and p["order_step"] == 1 and p["base_unit_label"] == "unité"
    assert p["retail_price"] is None and p["stock_quantity"] == 0

    # a second empty product gets another reference
    r2 = client.post(f"{API}/products", json={}, headers=admin)
    assert r2.status_code == 201 and r2.json()["sku"] != p["sku"]


def test_blank_strings_and_nulls_fall_back_to_defaults(client, admin):
    body = {"name": "  ", "sku": "", "slug": "Mon Produit Spécial", "moq": None, "order_step": "", "base_unit_label": "",
            "dimension_unit": None, "is_featured": None, "stock_quantity": None, "retail_price": ""}
    r = client.post(f"{API}/products", json=body, headers=admin)
    assert r.status_code == 201, r.text
    p = r.json()
    assert p["slug"] == "mon-produit-special"  # free text slug is cleaned instead of rejected
    assert p["moq"] == 1 and p["order_step"] == 1 and p["dimension_unit"] == "cm" and p["is_featured"] is False

    # same slug again → made unique instead of a database error
    r2 = client.post(f"{API}/products", json={"slug": "mon-produit-special"}, headers=admin)
    assert r2.status_code == 201 and r2.json()["slug"] != p["slug"]


def test_active_product_without_price_is_allowed_but_not_buyable(client, admin):
    r = client.post(f"{API}/products", json={"name": "Carton sur mesure", "status": "active"}, headers=admin)
    assert r.status_code == 201, r.text
    p = r.json()
    assert p["needs_review"] is False
    listed = client.get(f"{API}/products", params={"q": "Carton sur mesure"}).json()["items"]
    assert any(x["id"] == p["id"] and x["retail_price"] is None for x in listed)
    # the server never sells it without a price
    r = client.post(f"{API}/cart/items", json={"product_id": p["id"], "quantity": 1})
    assert r.status_code == 422 and r.json()["code"] == "price_on_request"


def test_naming_a_placeholder_product_clears_the_review_flag_and_keeps_stock(client, admin):
    p = client.post(f"{API}/products", json={"stock_quantity": 7}, headers=admin).json()
    assert p["stock_quantity"] == 7
    r = client.patch(f"{API}/products/{p['id']}", json={"name": "Film alimentaire", "sku": "", "moq": None}, headers=admin)
    assert r.status_code == 200, r.text
    q = r.json()
    assert q["name"] == "Film alimentaire" and q["needs_review"] is False
    assert q["sku"] == p["sku"] and q["moq"] == 1  # blanks kept the current values
    # full replace (PUT) without stock does not reset stock to 0
    r = client.put(f"{API}/products/{p['id']}", json={"name": "Film alimentaire 2"}, headers=admin)
    assert r.status_code == 200, r.text
    assert r.json()["stock_quantity"] == 7 and r.json()["sku"] == p["sku"]


def test_units_and_variants_without_codes_or_names(client, admin):
    r = client.post(f"{API}/products", json={"units": [{"label": "Carton de 6", "units_per": 6}, {}]}, headers=admin)
    assert r.status_code == 201, r.text
    p = r.json()
    codes = sorted(u["code"] for u in p["units"])
    assert codes == ["carton_de_6", "unite"]
    v = client.post(f"{API}/products/{p['id']}/variants", json={}, headers=admin)
    assert v.status_code == 201, v.text
    assert v.json()["sku"] == f"{p['sku']}-V1" and v.json()["name"] == f"{p['sku']}-V1"
    v2 = client.post(f"{API}/products/{p['id']}/variants", json={"name": ""}, headers=admin)
    assert v2.status_code == 201 and v2.json()["sku"] == f"{p['sku']}-V2"
    # blank name on update keeps the old name
    r = client.patch(f"{API}/products/{p['id']}/variants/{v.json()['id']}", json={"name": ""}, headers=admin)
    assert r.status_code == 200 and r.json()["name"] == f"{p['sku']}-V1"


def test_empty_category_and_attribute(client, admin):
    r = client.post(f"{API}/categories", json={}, headers=admin)
    assert r.status_code == 201, r.text
    c = r.json()
    assert c["name"] == "Nouvelle catégorie" and c["slug"].startswith("nouvelle-categorie")
    r2 = client.post(f"{API}/categories", json={"name": "", "slug": "Nouvelle Catégorie"}, headers=admin)
    assert r2.status_code == 201 and r2.json()["slug"] != c["slug"]
    # blank name on edit keeps the current name
    r3 = client.patch(f"{API}/categories/{c['id']}", json={"name": "", "sort_order": None}, headers=admin)
    assert r3.status_code == 200 and r3.json()["name"] == "Nouvelle catégorie"

    a = client.post(f"{API}/attributes", json={"name": "Grammage"}, headers=admin)
    assert a.status_code == 201 and a.json()["code"] == "grammage"
    a2 = client.post(f"{API}/attributes", json={}, headers=admin)
    assert a2.status_code == 201 and a2.json()["code"].startswith("attribut")
    a3 = client.post(f"{API}/attributes", json={"name": "Grammage"}, headers=admin)
    assert a3.status_code == 201 and a3.json()["code"] == "grammage_2"


def test_still_protected(client, admin, customer):
    # optional fields do not weaken permissions or uniqueness
    assert client.post(f"{API}/products", json={}, headers=customer).status_code == 403
    assert client.post(f"{API}/categories", json={}).status_code == 401
    first = client.post(f"{API}/products", json={"sku": "DUP-1"}, headers=admin)
    assert first.status_code == 201
    dup = client.post(f"{API}/products", json={"sku": "DUP-1"}, headers=admin)
    assert dup.status_code == 409 and dup.json()["code"] == "sku_taken"
    neg = client.post(f"{API}/products", json={"retail_price": -1}, headers=admin)
    assert neg.status_code == 422
