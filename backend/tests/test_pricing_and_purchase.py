from tests.conftest import API, checkout_payload, product_by_sku


def test_bulk_pricing_tiers_and_moq(client):
    p = product_by_sku(client, "DEMO-BOX-PIZZA-30")  # moq 100; tiers 100/500/1000/5000
    r = client.get(f"{API}/products/{p['id']}/price", params={"quantity": 50})
    assert r.status_code == 200
    assert r.json()["meets_moq"] is False and "Minimum" in r.json()["message"]

    q = client.get(f"{API}/products/{p['id']}/price", params={"quantity": 600}).json()
    assert q["unit_price"] == 0.58 and q["pricing_source"] == "tier"
    assert q["line_total"] == 348.0
    assert q["savings"] == round((0.65 - 0.58) * 600, 3)
    assert q["next_tier"]["min_quantity"] == 1000

    big = client.get(f"{API}/products/{p['id']}/price", params={"quantity": 6000}).json()
    assert big["unit_price"] == 0.45


def test_packaging_unit_conversion(client):
    p = product_by_sku(client, "DEMO-BOX-PIZZA-30")
    pack = next(u for u in p["units"] if u["code"] == "paquet")  # 100 per pack
    q = client.get(f"{API}/products/{p['id']}/price", params={"quantity": 10, "unit_id": pack["id"]}).json()
    assert q["base_quantity"] == 1000 and q["unit_price"] == 0.52 and q["line_total"] == 520.0


def test_full_purchase_flow_and_history_protection(client, customer, admin):
    home = client.get(f"{API}/products", params={"featured": True}).json()
    assert home["total"] >= 1
    p = product_by_sku(client, "DEMO-BOX-PIZZA-30")
    stock_before = client.get(f"{API}/admin/products/{p['id']}", headers=admin).json()["stock_quantity"]

    # MOQ enforced when adding to cart
    r = client.post(f"{API}/cart/items", json={"product_id": p["id"], "quantity": 10}, headers=customer)
    assert r.status_code == 422

    # client tries to inject a price: ignored (not part of the schema)
    r = client.post(f"{API}/cart/items", json={"product_id": p["id"], "quantity": 500, "unit_price": 0.001}, headers=customer)
    assert r.status_code == 201, r.text
    cart = r.json()
    assert cart["items"][0]["unit_price"] == 0.58 and cart["totals"]["subtotal"] == 290.0

    r = client.patch(f"{API}/cart/items/{cart['items'][0]['id']}", json={"quantity": 1000}, headers=customer)
    assert r.json()["totals"]["subtotal"] == 520.0

    r = client.post(f"{API}/orders", json=checkout_payload(client, save_address=True), headers=customer)
    assert r.status_code == 201, r.text
    order = r.json()
    assert order["reference"].startswith("CMD-") and order["status"] == "pending"
    assert order["total"] == 520.0 and order["items"][0]["unit_price"] == 0.52
    assert client.get(f"{API}/cart", headers=customer).json()["item_count"] == 0

    after = client.get(f"{API}/admin/products/{p['id']}", headers=admin).json()["stock_quantity"]
    assert after == stock_before - 1000

    # catalog price change must not alter the past order
    r = client.put(f"{API}/products/{p['id']}/pricing-tiers", json=[{"min_quantity": 100, "unit_price": "0.900"}], headers=admin)
    assert r.status_code == 200
    again = client.get(f"{API}/account/orders/{order['reference']}", headers=customer).json()
    assert again["items"][0]["unit_price"] == 0.52 and again["total"] == 520.0

    # tracking + history
    t = client.get(f"{API}/orders/track", params={"reference": order["reference"], "email": "client@test.tn"})
    assert t.status_code == 200 and t.json()["status"] == "pending"
    assert client.get(f"{API}/orders/track", params={"reference": order["reference"], "email": "x@y.tn"}).status_code == 404
    assert client.get(f"{API}/account/orders", headers=customer).json()["total"] == 1
    assert len(client.get(f"{API}/account/addresses", headers=customer).json()) == 1


def test_order_status_workflow_and_cancel_restock(client, customer, admin):
    p = product_by_sku(client, "DEMO-ADH-48")
    client.post(f"{API}/cart/items", json={"product_id": p["id"], "quantity": 12}, headers=customer)
    order = client.post(f"{API}/orders", json=checkout_payload(client), headers=customer).json()
    stock = lambda: client.get(f"{API}/admin/products/{p['id']}", headers=admin).json()["stock_quantity"]  # noqa: E731
    s1 = stock()
    bad = client.post(f"{API}/admin/orders/{order['id']}/status", json={"status": "delivered"}, headers=admin)
    assert bad.status_code == 409
    ok = client.post(f"{API}/admin/orders/{order['id']}/status", json={"status": "confirmed"}, headers=admin)
    assert ok.status_code == 200 and ok.json()["status"] == "confirmed"
    client.post(f"{API}/admin/orders/{order['id']}/status", json={"status": "cancelled", "note": "client"}, headers=admin)
    assert stock() == s1 + 12
    csv = client.get(f"{API}/admin/orders/export.csv", headers=admin)
    assert csv.status_code == 200 and order["reference"] in csv.text


def test_wholesale_and_negotiated_pricing(client, admin):
    r = client.post(f"{API}/auth/register", json={
        "email": "pro@test.tn", "password": "Pro-pass-12", "full_name": "Pro", "account_type": "business",
        "business": {"company_name": "Resto SARL", "tax_id": "1234567/A"}})
    assert r.status_code == 201
    pro = {"Authorization": f"Bearer {r.json()['access_token']}"}
    p = product_by_sku(client, "DEMO-ADH-48")  # retail 2.900, wholesale 2.500
    assert client.get(f"{API}/products/{p['id']}/price", params={"quantity": 6}, headers=pro).json()["unit_price"] == 2.9  # pending

    bp = client.get(f"{API}/admin/business-profiles", params={"status": "pending"}, headers=admin).json()["items"][0]
    client.post(f"{API}/admin/business-profiles/{bp['id']}/review", json={"status": "approved", "price_group": "wholesale"}, headers=admin)
    q = client.get(f"{API}/products/{p['id']}/price", params={"quantity": 6}, headers=pro).json()
    assert q["unit_price"] == 2.5 and q["pricing_source"] == "wholesale"

    uid = client.get(f"{API}/auth/me", headers=pro).json()["id"]
    r = client.post(f"{API}/admin/customer-pricing", json={"user_id": uid, "product_id": p["id"], "unit_price": "2.200"}, headers=admin)
    assert r.status_code == 201
    q = client.get(f"{API}/products/{p['id']}/price", params={"quantity": 6}, headers=pro).json()
    assert q["unit_price"] == 2.2 and q["pricing_source"] == "negotiated"
