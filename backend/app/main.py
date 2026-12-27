import logging
import time

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from app.api.v1 import api_router
from app.core.config import get_settings
from app.core.database import SessionLocal
from app.core.errors import register_error_handlers

settings = get_settings()
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("app")

app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description="E-commerce & B2B packaging platform API — catalog, MOQ & bulk pricing, cart, orders, quotations, admin.",
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
    swagger_ui_parameters={"persistAuthorization": True},
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)


@app.middleware("http")
async def security_and_timing(request: Request, call_next):
    start = time.perf_counter()
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    if request.url.path.startswith(settings.api_prefix):
        log.info("%s %s %s %.0fms", request.method, request.url.path, response.status_code, (time.perf_counter() - start) * 1000)
    return response


register_error_handlers(app)
app.include_router(api_router, prefix=settings.api_prefix)

settings.public_media_path.mkdir(parents=True, exist_ok=True)
settings.private_media_path.mkdir(parents=True, exist_ok=True)
# Only the *public* folder (product images) is served statically. Quotation files go through an authenticated endpoint.
app.mount("/media", StaticFiles(directory=settings.public_media_path), name="media")


@app.get("/health", tags=["Health"])
def health():
    db_ok = True
    try:
        with SessionLocal() as db:
            db.execute(text("SELECT 1"))
    except Exception:  # pragma: no cover
        db_ok = False
    return {"status": "ok" if db_ok else "degraded", "database": db_ok}
