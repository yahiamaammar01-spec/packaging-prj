import logging

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError

log = logging.getLogger("app.errors")


class AppError(Exception):
    """Business error with a stable machine-readable code and an HTTP status."""

    def __init__(self, message: str, code: str = "error", status_code: int = 400, extra: dict | None = None):
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code
        self.extra = extra or {}


class NotFound(AppError):
    def __init__(self, what: str = "Resource"):
        super().__init__(f"{what} not found", "not_found", status.HTTP_404_NOT_FOUND)


class Forbidden(AppError):
    def __init__(self, message: str = "Not allowed"):
        super().__init__(message, "forbidden", status.HTTP_403_FORBIDDEN)


class Conflict(AppError):
    def __init__(self, message: str, code: str = "conflict"):
        super().__init__(message, code, status.HTTP_409_CONFLICT)


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def _app_error(_: Request, exc: AppError):
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.message, "code": exc.code, **({"extra": exc.extra} if exc.extra else {})},
        )

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError):
        errors = [
            {"field": ".".join(str(p) for p in e.get("loc", []) if p not in ("body", "query", "path")), "message": e.get("msg")}
            for e in exc.errors()
        ]
        return JSONResponse(status_code=422, content={"detail": "Validation error", "code": "validation_error", "errors": errors})

    @app.exception_handler(IntegrityError)
    async def _integrity(_: Request, exc: IntegrityError):
        log.warning("Integrity error: %s", exc.orig)
        return JSONResponse(status_code=409, content={"detail": "Conflicts with existing data (duplicate or invalid reference)", "code": "integrity_error"})

    @app.exception_handler(Exception)
    async def _unhandled(_: Request, exc: Exception):
        log.exception("Unhandled error", exc_info=exc)
        return JSONResponse(status_code=500, content={"detail": "Internal server error", "code": "internal_error"})
