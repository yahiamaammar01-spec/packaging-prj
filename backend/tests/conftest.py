import os
import tempfile
from pathlib import Path

_tmp = Path(tempfile.mkdtemp(prefix="ecofilm-tests-"))
os.environ["DATABASE_URL"] = f"sqlite:///{(_tmp / 'test.db').as_posix()}"
os.environ["JWT_SECRET"] = "test-secret-test-secret-test-secret-42"
os.environ["UPLOAD_DIR"] = str(_tmp / "uploads")
os.environ["RATE_LIMIT_AUTH_PER_MINUTE"] = "1000"
os.environ["RATE_LIMIT_PUBLIC_FORMS_PER_MINUTE"] = "1000"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core.database import SessionLocal, engine  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Base, User  # noqa: E402
from app.models.enums import UserRole  # noqa: E402
from app.seed import seed_demo, seed_reference  # noqa: E402

API = "/api/v1"


@pytest.fixture(autouse=True)
def fresh_db():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        seed_reference(db)
        seed_demo(db)
        db.add(User(email="admin@test.tn", password_hash=hash_password("Admin-pass-1"), full_name="Admin", role=UserRole.admin))
        db.commit()
    yield


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture
def db():
    with SessionLocal() as s:
        yield s


def login(client, email, password) -> dict:
    r = client.post(f"{API}/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture
def admin(client):
    return login(client, "admin@test.tn", "Admin-pass-1")


@pytest.fixture
def customer(client):
    r = client.post(f"{API}/auth/register", json={"email": "client@test.tn", "password": "Client-pass-1", "full_name": "Client Test", "phone": "20123456"})
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def product_by_sku(client, sku: str) -> dict:
    r = client.get(f"{API}/products/{sku.lower()}")
    assert r.status_code == 200, r.text
    return r.json()


def checkout_payload(client, **extra) -> dict:
    ship = client.get(f"{API}/shipping-methods").json()[0]["id"]
    return {"customer_name": "Client Test", "email": "client@test.tn", "phone": "20123456", "address_line1": "12 rue de l'Industrie",
            "city": "Sfax", "postal_code": "3000", "shipping_method_id": ship, **extra}
