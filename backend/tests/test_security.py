from tests.conftest import API


ADMIN_ENDPOINTS = [
    ("get", "/admin/dashboard"), ("get", "/admin/orders"), ("get", "/admin/customers"), ("get", "/admin/products"),
    ("get", "/admin/quotations"), ("get", "/admin/inventory"), ("get", "/admin/settings"), ("post", "/categories"),
    ("post", "/products"), ("get", "/admin/products-export"),
]


def test_admin_endpoints_require_auth_and_role(client, customer):
    for method, path in ADMIN_ENDPOINTS:
        assert getattr(client, method)(f"{API}{path}").status_code == 401, path
        assert getattr(client, method)(f"{API}{path}", headers=customer).status_code == 403, path


def test_invalid_token_and_credentials(client):
    assert client.get(f"{API}/auth/me", headers={"Authorization": "Bearer nope"}).status_code == 401
    assert client.post(f"{API}/auth/login", json={"email": "admin@test.tn", "password": "wrong"}).status_code == 401


def test_registration_validation(client):
    weak = client.post(f"{API}/auth/register", json={"email": "a@b.tn", "password": "12345678", "full_name": "AB"})
    assert weak.status_code == 422 and weak.json()["code"] == "validation_error"
    bad_email = client.post(f"{API}/auth/register", json={"email": "nope", "password": "Abcdef12", "full_name": "AB"})
    assert bad_email.status_code == 422
    ok = client.post(f"{API}/auth/register", json={"email": "A@B.tn", "password": "Abcdef12", "full_name": "AB"})
    assert ok.status_code == 201 and ok.json()["user"]["role"] == "customer"
    dup = client.post(f"{API}/auth/register", json={"email": "a@b.tn", "password": "Abcdef12", "full_name": "AB"})
    assert dup.status_code == 409


def test_customer_cannot_escalate_or_see_others(client, customer):
    # role is not accepted at registration / profile update
    client.patch(f"{API}/auth/me", headers=customer, json={"role": "admin"})
    assert client.get(f"{API}/auth/me", headers=customer).json()["role"] == "customer"
    assert client.get(f"{API}/account/orders/CMD-2026-00001", headers=customer).status_code == 404
    assert client.get(f"{API}/admin/customers/1", headers=customer).status_code == 403


def test_public_catalog_hides_internal_fields(client):
    items = client.get(f"{API}/products").json()["items"]
    assert items and all("wholesale_price" not in i and "internal_ref" not in i for i in items)


def test_sql_injection_attempt_is_harmless(client):
    r = client.get(f"{API}/products", params={"q": "'; DROP TABLE products; --"})
    assert r.status_code == 200 and r.json()["total"] == 0
    assert client.get(f"{API}/products").json()["total"] > 0
    assert client.get(f"{API}/products", params={"sort": "password_hash"}).status_code == 400


def test_rate_limit(client, monkeypatch):
    from app.core import rate_limit

    monkeypatch.setattr(rate_limit, "get_settings", lambda: type("S", (), {"rate_limit_auth_per_minute": 3})())
    rate_limit.reset_rate_limits()
    codes = [client.post(f"{API}/auth/login", json={"email": "x@y.tn", "password": "nope"}).status_code for _ in range(5)]
    assert codes[:3] == [401, 401, 401] and codes[3] == 429
    rate_limit.reset_rate_limits()
