"""Seeds shared bit-for-bit with the client (frontend/src/game/rng.ts)."""

import secrets
from datetime import UTC, date, datetime

EPOCH = date(2026, 1, 1)


def hash_string(value: str) -> int:
    """32-bit FNV-1a over UTF-16 code units — identical to the TypeScript ``hashString``."""
    h = 0x811C9DC5
    data = value.encode("utf-16-le")
    for i in range(0, len(data), 2):
        h ^= data[i] | (data[i + 1] << 8)
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h


def daily_number(now: datetime | None = None) -> int:
    today = (now or datetime.now(UTC)).astimezone(UTC).date()
    return (today - EPOCH).days + 1


def seed_for(mode: str, now: datetime | None = None) -> tuple[int, int | None]:
    """Return (seed, daily_number) for a new run."""
    n = daily_number(now)
    if mode == "daily":
        return hash_string(f"daily:{n}"), n
    if mode == "speedrun":
        return hash_string(f"speedrun:week:{n // 7}"), None
    return secrets.randbits(32) or 1, None
