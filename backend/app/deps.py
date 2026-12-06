"""Shared request dependencies: client IP behind proxies and token-bucket rate limiting."""

from collections.abc import Awaitable, Callable

import structlog
from fastapi import HTTPException, Request, status

from .config import get_settings
from .metrics import RATE_LIMITED
from .redis_client import take_token

log = structlog.get_logger()


def client_ip(request: Request) -> str:
    """Rightmost-untrusted X-Forwarded-For hop (Nginx appends the real peer)."""
    hops = [h.strip() for h in request.headers.get("x-forwarded-for", "").split(",") if h.strip()]
    trusted = get_settings().trusted_proxies
    if hops and trusted > 0:
        return hops[max(0, len(hops) - trusted)]
    return request.client.host if request.client else "unknown"


def rate_limit(bucket: str) -> Callable[[Request], Awaitable[None]]:
    async def dependency(request: Request) -> None:
        capacity, rate = getattr(get_settings(), f"rl_{bucket}")
        key = f"rl:{bucket}:{client_ip(request)}"
        try:
            allowed, _left, retry_ms = await take_token(key, capacity, rate)
        except Exception as exc:  # fail open: never take the game down because Redis hiccupped
            log.warning("ratelimit.unavailable", error=str(exc))
            return
        if not allowed:
            RATE_LIMITED.labels(bucket=bucket).inc()
            raise HTTPException(
                status.HTTP_429_TOO_MANY_REQUESTS,
                "slow down, moderator",
                headers={"Retry-After": str(max(1, retry_ms // 1000))},
            )

    return dependency
