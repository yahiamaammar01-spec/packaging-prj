"""Idempotent seed: reference data (categories, attributes, shipping, settings) + first admin.

    python -m app.seed            # reference data + admin from FIRST_ADMIN_EMAIL / FIRST_ADMIN_PASSWORD
    python -m app.seed --demo     # also adds clearly-labelled DEMO products (SKU "DEMO-...", needs_review)

Demo products exist only to try the storefront. Their prices are placeholders: delete or replace
them with the real catalog (Admin → Import) before going live. Nothing here overwrites existing rows.
"""

import sys
from decimal import Decimal

from sqlalchemy import select

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models import (
    PricingTier,
    Product,
    ProductAttribute,
    ProductAttributeValue,
    ProductCategory,
    ProductUnit,
    ShippingMethod,
    User,
)
from app.models.enums import AttributeType, MovementReason, ProductStatus, TierGroup, UserRole
from app.services import inventory

CATEGORIES = [
    ("Film étirable", "film-etirable", "roll", "Films étirables manuels et machine pour palettisation."),
    ("Boîtes en carton", "boites-carton", "box", "Cartons d'expédition, caisses et boîtes."),
    ("Sacs en papier", "sacs-papier", "bag", "Sacs kraft, sacs à poignées, sacs boutique."),
    ("Sacs en plastique", "sacs-plastique", "bag", "Sachets, sacs bretelles et sacs poubelle."),
    ("Emballage alimentaire", "emballage-alimentaire", "food", "Boîtes à pizza, barquettes, emballages traiteur."),
    ("Emballage jetable", "emballage-jetable", "plate", "Assiettes, couverts et articles à usage unique."),
    ("Gobelets et contenants", "gobelets-contenants", "cup", "Gobelets, pots, bols et couvercles."),
    ("Accessoires d'emballage", "accessoires-emballage", "tape", "Rubans adhésifs, papier bulle, étiquettes, dévidoirs."),
    ("Emballage personnalisé", "emballage-personnalise", "brush", "Emballages imprimés à votre logo, sur devis."),
    ("Emballage industriel", "emballage-industriel", "factory", "Solutions pour l'industrie et la logistique."),
]

ATTRIBUTES = [
    ("cardboard_type", "Type de carton", AttributeType.select, None, ["Simple cannelure", "Double cannelure", "Triple cannelure", "Microcannelure"]),
    ("paper_material", "Type de papier", AttributeType.text, None, None),
    ("handles", "Poignées", AttributeType.select, None, ["Sans", "Torsadées", "Plates", "Découpées"]),
    ("printing_options", "Options d'impression", AttributeType.text, None, None),
    ("capacity", "Capacité", AttributeType.number, "ml", None),
    ("lid_compatibility", "Couvercle compatible", AttributeType.text, None, None),
    ("roll_length", "Longueur du rouleau", AttributeType.number, "m", None),
    ("roll_width", "Largeur du rouleau", AttributeType.number, "mm", None),
    ("core_diameter", "Diamètre du mandrin", AttributeType.number, "mm", None),
    ("stretch_rate", "Taux d'étirement", AttributeType.number, "%", None),
    ("film_type", "Type de film", AttributeType.select, None, ["Manuel", "Machine", "Pré-étiré"]),
]

SHIPPING = [
    ("delivery", "Livraison à domicile", "Tarif à configurer par l'administrateur.", 1),
    ("pickup", "Retrait sur place", "Retrait au dépôt (adresse dans les paramètres).", 2),
]


def seed_reference(db) -> None:
    for i, (name, slug, icon, desc) in enumerate(CATEGORIES):
        if db.scalar(select(ProductCategory.id).where(ProductCategory.slug == slug)) is None:
            db.add(ProductCategory(name=name, slug=slug, icon=icon, description=desc, sort_order=i))
    for i, (code, name, dtype, unit, options) in enumerate(ATTRIBUTES):
        if db.scalar(select(ProductAttribute.id).where(ProductAttribute.code == code)) is None:
            db.add(ProductAttribute(code=code, name=name, data_type=dtype, unit=unit, options=options, sort_order=i, is_filterable=dtype == AttributeType.select))
    for code, name, desc, order in SHIPPING:
        if db.scalar(select(ShippingMethod.id).where(ShippingMethod.code == code)) is None:
            db.add(ShippingMethod(code=code, name=name, description=desc, fee=Decimal(0), sort_order=order))
    db.flush()


def seed_admin(db) -> None:
    s = get_settings()
    if not (s.first_admin_email and s.first_admin_password):
        print("FIRST_ADMIN_EMAIL / FIRST_ADMIN_PASSWORD not set: no admin created")
        return
    email = s.first_admin_email.lower()
    # Same validation as the login endpoint, otherwise the admin could never sign in (e.g. reserved ".local" domains).
    from email_validator import EmailNotValidError, validate_email
    try:
        validate_email(email, check_deliverability=False)
    except EmailNotValidError as exc:
        raise SystemExit(f"FIRST_ADMIN_EMAIL is not a valid address: {exc}") from None
    if db.scalar(select(User.id).where(User.email == email)) is None:
        db.add(User(email=email, password_hash=hash_password(s.first_admin_password), full_name="Administrateur", role=UserRole.admin))
        print(f"Admin created: {email}")


DEMO = [
    # sku, name, category, material, color, unit, moq, price, wholesale, tiers, units, attrs, flags
    ("DEMO-FILM-MAN-23", "Film étirable manuel 23 µm – 500 mm", "film-etirable", "LLDPE", "Transparent", "rouleau", 6, "18.000", "16.500",
     [(6, "18.000"), (36, "16.900"), (120, "15.800")], [("carton", "Carton de 6", 6)], {"film_type": "Manuel", "roll_width": "500", "stretch_rate": "150"}, dict(is_featured=True, is_best_seller=True)),
    ("DEMO-FILM-MACH-20", "Film étirable machine 20 µm – 500 mm", "film-etirable", "LLDPE", "Transparent", "rouleau", 4, "42.000", "39.000",
     [(4, "42.000"), (40, "39.500")], [("palette", "Palette de 40", 40)], {"film_type": "Machine", "roll_width": "500"}, dict(is_featured=True)),
    ("DEMO-BOX-PIZZA-30", "Boîte à pizza en carton – 30 cm", "emballage-alimentaire", "Carton", "Kraft", "boîte", 100, "0.650", None,
     [(100, "0.650"), (500, "0.580"), (1000, "0.520"), (5000, "0.450")], [("paquet", "Paquet de 100", 100)], {"cardboard_type": "Microcannelure"}, dict(is_best_seller=True)),
    ("DEMO-CARTON-40", "Carton d'expédition double cannelure 40×30×30 cm", "boites-carton", "Carton", "Brun", "carton", 50, "2.400", "2.100",
     [(50, "2.400"), (250, "2.150"), (1000, "1.900")], [("lot", "Lot de 25", 25)], {"cardboard_type": "Double cannelure"}, dict(is_new=True, is_featured=True)),
    ("DEMO-SAC-KRAFT-M", "Sac kraft à poignées torsadées – moyen", "sacs-papier", "Papier kraft", "Kraft", "sac", 100, "0.450", None,
     [(100, "0.450"), (500, "0.390"), (2000, "0.340")], [("paquet", "Paquet de 50", 50)], {"handles": "Torsadées"}, dict(is_new=True, is_customizable=True)),
    ("DEMO-GOB-CARTON-25", "Gobelet carton 25 cl", "gobelets-contenants", "Carton", "Blanc", "gobelet", 500, "0.120", None,
     [(500, "0.120"), (2500, "0.100"), (10000, "0.085")], [("carton", "Carton de 1000", 1000)], {"capacity": "250"}, dict(is_best_seller=True, is_customizable=True)),
    ("DEMO-ADH-48", "Ruban adhésif marron 48 mm × 100 m", "accessoires-emballage", "Polypropylène", "Marron", "rouleau", 6, "2.900", "2.500",
     [(6, "2.900"), (36, "2.600")], [("carton", "Carton de 36", 36)], {}, dict(is_new=True)),
    ("DEMO-BULLE-50", "Rouleau papier bulle 50 cm × 50 m", "accessoires-emballage", "Polyéthylène", "Transparent", "rouleau", 1, "28.000", "25.000",
     [(1, "28.000"), (10, "25.500")], [], {"roll_length": "50"}, dict()),
]


def seed_demo(db) -> None:
    cats = {c.slug: c for c in db.scalars(select(ProductCategory))}
    attrs = {a.code: a for a in db.scalars(select(ProductAttribute))}
    for sku, name, cat, material, color, unit, moq, price, wholesale, tiers, units, av, flags in DEMO:
        if db.scalar(select(Product.id).where(Product.sku == sku)):
            continue
        p = Product(
            sku=sku, name=name, slug=sku.lower(), category_id=cats[cat].id, material=material, color=color, base_unit_label=unit, moq=moq,
            retail_price=Decimal(price), wholesale_price=Decimal(wholesale) if wholesale else None, status=ProductStatus.active,
            short_description=f"{name}. Produit de démonstration.", low_stock_threshold=moq * 2,
            description="Produit de démonstration ajouté pour tester la boutique. Remplacez-le par votre catalogue réel (prix, stock et caractéristiques à confirmer).",
            needs_review=True, review_notes="DEMO — prix et caractéristiques fictifs, à remplacer.", stock_quantity=0, **flags,
        )
        for i, (mn, up) in enumerate(tiers):
            mx = tiers[i + 1][0] - 1 if i + 1 < len(tiers) else None
            p.pricing_tiers.append(PricingTier(price_group=TierGroup.all, min_quantity=mn, max_quantity=mx, unit_price=Decimal(up)))
        p.units.append(ProductUnit(code="unit", label=unit, units_per=1, is_default=True))
        for code, label, n in units:
            p.units.append(ProductUnit(code=code, label=label, units_per=n))
        db.add(p)
        db.flush()
        for code, value in av.items():
            db.add(ProductAttributeValue(product_id=p.id, attribute_id=attrs[code].id, value=value))
        inventory.move(db, p, moq * 40, MovementReason.manual, note="Stock de démonstration")
    print(f"Demo products ensured: {len(DEMO)}")


def main() -> None:
    with SessionLocal() as db:
        seed_reference(db)
        seed_admin(db)
        if "--demo" in sys.argv:
            seed_demo(db)
        db.commit()
    print("Seed complete")


if __name__ == "__main__":
    main()
