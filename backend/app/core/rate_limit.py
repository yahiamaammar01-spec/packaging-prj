"""Small in-memory sliding-window rate limiter used as a FastAPI dependency.

Good enough for a single backend instance. If the API is scaled horizontally,
swap the store for Redis behind the same interface.
"""

import threading
import time
from collections import defaultdict, deque

from fastapi import Request

from app.core.config import get_settings
from app.core.errors import AppError

_lock = threading.Lock()
_hits: dict[str, deque[float]] = defaultdict(deque)


def _client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _check(key: str, limit: int, window: float = 60.0) -> None:
    now = time.monotonic()
    with _lock:
        q = _hits[key]
        while q and now - q[0] > window:
            q.popleft()
        if len(q) >= limit:
            raise AppError("Too many requests, please retry in a minute", "rate_limited", 429)
        q.append(now)


def reset_rate_limits() -> None:
    with _lock:
        _hits.clear()


def auth_rate_limit(request: Request) -> None:
    _check(f"auth:{request.url.path}:{_client_ip(request)}", get_settings().rate_limit_auth_per_minute)


def form_rate_limit(request: Request) -> None:
    _check(f"form:{request.url.path}:{_client_ip(request)}", get_settings().rate_limit_public_forms_per_minute)
