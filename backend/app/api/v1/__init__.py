from fastapi import APIRouter

from app.api.v1 import (
    account,
    admin_customers,
    admin_misc,
    admin_orders,
    attributes,
    auth,
    cart,
    categories,
    products,
    quotations,
    shipping,
)

api_router = APIRouter()
for module in (auth, account, categories, attributes, products, shipping, cart, quotations, admin_orders, admin_customers, admin_misc):
    api_router.include_router(module.router)
api_router.include_router(quotations.admin)
