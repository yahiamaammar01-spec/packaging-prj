from fastapi import APIRouter, Request
from sqlalchemy import select

from app.core.errors import NotFound
from app.dependencies.auth import DB, CartToken, OptionalUser
from app.models import Order
from app.schemas.commerce import CartItemIn, CartItemUpdate, CartOut, CheckoutIn, OrderOut, OrderTrackOut
from app.services import cart as cart_service
from app.services import orders as order_service
from app.services.audit import audit

router = APIRouter(tags=["Cart & checkout"])

# Guests are identified by the X-Cart-Token header returned in every cart response.


@router.get("/cart", response_model=CartOut)
def get_cart(db: DB, user: OptionalUser, token: CartToken, shipping_method_id: int | None = None):
    cart = cart_service.get_cart(db, user, token)
    db.commit()
    return cart_service.cart_view(db, cart, user, shipping_method_id)


@router.post("/cart/items", response_model=CartOut, status_code=201)
def add_to_cart(data: CartItemIn, db: DB, user: OptionalUser, token: CartToken):
    cart = cart_service.get_cart(db, user, token)
    cart_service.add_item(db, cart, user, data.product_id, data.quantity, data.unit_id, data.variant_id)
    db.commit()
    return cart_service.cart_view(db, cart, user)


@router.patch("/cart/items/{item_id}", response_model=CartOut)
def update_cart_item(item_id: int, data: CartItemUpdate, db: DB, user: OptionalUser, token: CartToken):
    cart = cart_service.get_cart(db, user, token)
    cart_service.update_item(db, cart, user, item_id, data.quantity, data.unit_id)
    db.commit()
    return cart_service.cart_view(db, cart, user)


@router.delete("/cart/items/{item_id}", response_model=CartOut)
def remove_cart_item(item_id: int, db: DB, user: OptionalUser, token: CartToken):
    cart = cart_service.get_cart(db, user, token)
    cart_service.remove_item(db, cart, item_id)
    db.commit()
    return cart_service.cart_view(db, cart, user)


@router.delete("/cart", response_model=CartOut)
def clear_cart(db: DB, user: OptionalUser, token: CartToken):
    cart = cart_service.get_cart(db, user, token)
    cart.items.clear()
    db.commit()
    return cart_service.cart_view(db, cart, user)


@router.post("/orders", response_model=OrderOut, status_code=201, summary="Checkout: turns the cart into an order (prices recomputed server-side)")
def checkout(data: CheckoutIn, db: DB, user: OptionalUser, token: CartToken, request: Request):
    cart = cart_service.get_cart(db, user, token)
    order = order_service.place_order(db, cart, user, data)
    audit(db, user, "place_order", "order", order.id, {"reference": order.reference, "total": float(order.total)}, request)
    db.commit()
    return order


@router.get("/orders/track", response_model=OrderTrackOut, summary="Public order tracking by reference + email")
def track_order(reference: str, email: str, db: DB):
    o = db.scalar(select(Order).where(Order.reference == reference.strip().upper()))
    if o is None or o.email.lower() != email.strip().lower():
        raise NotFound("Order")
    return o
