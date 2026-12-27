import io
import json
from datetime import date, timedelta

from PIL import Image

from tests.conftest import API


def _png() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (20, 20), (61, 138, 76)).save(buf, "PNG")
    return buf.getvalue()


REQUEST = {
    "contact_name": "Sami B.", "email": "sami@resto.tn", "phone": "98123456", "company_name": "Resto Sfax",
    "product_type": "Boîte à pizza imprimée", "material": "Carton kraft", "width": 33, "length": 33, "height": 4,
    "quantity": 5000, "printing_required": True, "printing_colors": 2, "instructions": "Logo sur le couvercle",
    "delivery_location": "Sfax",
}


def test_quotation_lifecycle_guest(client, admin):
    r = client.post(f"{API}/quotations", data={"data": json.dumps(REQUEST)},
                    files=[("logo", ("logo.png", _png(), "image/png")), ("references", ("ref.pdf", b"%PDF-1.4 test", "application/pdf"))])
    assert r.status_code == 201, r.text
    ref, token = r.json()["reference"], r.json()["access_token"]
    assert ref.startswith("DEV-")

    # nobody without the token can read it
    assert client.get(f"{API}/quotations/{ref}").status_code == 404

    lst = client.get(f"{API}/admin/quotations", params={"status": "submitted"}, headers=admin).json()
    qid = lst["items"][0]["id"]
    detail = client.get(f"{API}/admin/quotations/{qid}", headers=admin).json()
    assert len(detail["files"]) == 2
    f = client.get(f"{API}/admin/quotations/{qid}/files/{detail['files'][0]['id']}", headers=admin)
    assert f.status_code == 200 and "attachment" in f.headers["content-disposition"]

    client.post(f"{API}/admin/quotations/{qid}/status", json={"status": "under_review"}, headers=admin)
    client.patch(f"{API}/admin/quotations/{qid}", json={"internal_notes": "Vérifier stock kraft", "quantity": 6000}, headers=admin)
    # cannot send before an offer exists
    assert client.post(f"{API}/admin/quotations/{qid}/send", headers=admin).status_code == 409

    offer = {"items": [{"description": "Boîte pizza 33 cm imprimée 2 couleurs", "quantity": 6000, "unit_price": "0.700"},
                       {"description": "Cliché d'impression", "quantity": 1, "unit_price": "150"}],
             "shipping_fee": "40", "lead_time_days": 15, "valid_until": (date.today() + timedelta(days=30)).isoformat(),
             "offer_message": "Merci pour votre demande."}
    r = client.put(f"{API}/admin/quotations/{qid}/offer", json=offer, headers=admin)
    assert r.status_code == 200 and r.json()["offer_total"] == 4390.0 and r.json()["status"] == "prepared"

    # prepared offer is hidden from the customer
    hidden = client.get(f"{API}/quotations/{ref}", params={"token": token}).json()
    assert hidden["offer_total"] is None and hidden["items"] == []

    assert client.post(f"{API}/admin/quotations/{qid}/send", headers=admin).json()["status"] == "sent"
    seen = client.get(f"{API}/quotations/{ref}", params={"token": token}).json()
    assert seen["offer_total"] == 4390.0 and "internal_notes" not in seen

    r = client.post(f"{API}/quotations/{ref}/accept", params={"token": token}, json={"note": "OK pour nous"})
    assert r.status_code == 200 and r.json()["status"] == "accepted"
    assert client.post(f"{API}/quotations/{ref}/reject", params={"token": token}, json={}).status_code == 409

    order = client.post(f"{API}/admin/quotations/{qid}/convert", headers=admin)
    assert order.status_code == 201, order.text
    assert order.json()["total"] == 4390.0 and order.json()["quotation_id"] == qid
    final = client.get(f"{API}/admin/quotations/{qid}", headers=admin).json()
    assert final["status"] == "converted" and final["converted_order_id"] == order.json()["id"]
    statuses = [h["to_status"] for h in final["history"]]
    assert statuses[:2] == ["submitted", "under_review"] and statuses[-1] == "converted"


def test_quotation_rejects_bad_files(client):
    r = client.post(f"{API}/quotations", data={"data": json.dumps(REQUEST)}, files=[("logo", ("evil.exe", b"MZ...", "application/octet-stream"))])
    assert r.status_code == 415
    r = client.post(f"{API}/quotations", data={"data": json.dumps(REQUEST)}, files=[("logo", ("fake.png", b"not an image", "image/png"))])
    assert r.status_code == 415
    r = client.post(f"{API}/quotations", data={"data": json.dumps({**REQUEST, "quantity": 0})})
    assert r.status_code == 422


def test_quotation_damaged_image_is_rejected_without_leftover_files(client):
    from app.core.config import get_settings

    folder = get_settings().private_media_path / "quotations"
    before = {p for p in folder.rglob("*") if p.is_file()} if folder.exists() else set()
    damaged = bytearray(_png())
    damaged[-20] ^= 0xFF  # corrupt a chunk → Pillow raises SyntaxError (bad checksum)
    r = client.post(f"{API}/quotations", data={"data": json.dumps(REQUEST)},
                    files=[("references", ("ok.pdf", b"%PDF-1.4 test", "application/pdf")), ("logo", ("broken.png", bytes(damaged), "image/png"))])
    assert r.status_code == 415, r.text
    after = {p for p in folder.rglob("*") if p.is_file()} if folder.exists() else set()
    assert after == before
