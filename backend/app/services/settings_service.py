"""Business configuration stored in the `settings` table.

Contact details, tax and commercial rules are NOT hardcoded: admins edit them in the dashboard.
Values left empty are shown as "to be completed" in the admin.
"""

from copy import deepcopy

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Setting

DEFAULTS: dict = {
    "company_name": "Eco Film",
    "company_tagline": "Fabrication & distribution de film étirable",
    "company_description": "",
    "contact_phone": "",
    "contact_whatsapp": "",
    "contact_email": "",
    "contact_address": "",
    "opening_hours": "",
    "social_facebook": "",
    "social_instagram": "",
    "currency": "TND",
    "currency_decimals": 3,
    # Tax: configure to match how the business invoices. prices_include_tax=True means catalog prices are TTC.
    "tax_rate": 0,
    "prices_include_tax": True,
    "default_language": "fr",
    "languages": ["fr", "ar", "en"],
    "quotation_validity_days": 30,
    "default_low_stock_threshold": 20,
    "allow_guest_checkout": True,
    "min_order_amount": 0,
    "payment_methods": ["cash_on_delivery"],
    "testimonials": [],
}

PUBLIC_KEYS = {
    "company_name", "company_tagline", "company_description", "contact_phone", "contact_whatsapp",
    "contact_email", "contact_address", "opening_hours", "social_facebook", "social_instagram",
    "currency", "currency_decimals", "tax_rate", "prices_include_tax", "default_language", "languages",
    "allow_guest_checkout", "min_order_amount", "payment_methods", "testimonials",
}


def get_all(db: Session) -> dict:
    data = deepcopy(DEFAULTS)
    for s in db.scalars(select(Setting)):
        data[s.key] = s.value
    return data


def get_public(db: Session) -> dict:
    return {k: v for k, v in get_all(db).items() if k in PUBLIC_KEYS}


def get_value(db: Session, key: str):
    row = db.get(Setting, key)
    return row.value if row else DEFAULTS.get(key)


def update(db: Session, values: dict) -> dict:
    for key, value in values.items():
        if key not in DEFAULTS:
            continue
        row = db.get(Setting, key)
        if row:
            row.value = value
        else:
            db.add(Setting(key=key, value=value))
    db.flush()
    return get_all(db)
