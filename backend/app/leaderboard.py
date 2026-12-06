"""
Redis sorted-set leaderboards.

* ``lb:story`` / ``lb:speedrun`` / ``lb:daily-<n>``: score = seconds, lower is better.
* ``lb:endless``: score = posts cleared, higher is better.
Names live in one hash (``lb:names``) so a rename shows up on every board at once. Top-N reads
are micro-cached in-process for a second: under a launch spike thousands of report screens ask
for the same top 10, and Redis only sees one request per instance per second.
"""

import time

from .config import get_settings
from .redis_client import best_score, get_redis
from .schemas import Leaderboard, LeaderboardEntry

NAMES = "lb:names"
_cache: dict[tuple[str, int], tuple[float, list[tuple[str, float]], int]] = {}
CACHE_TTL = 1.0


def board_for(mode: str, daily: int | None) -> str:
    return f"daily-{daily}" if mode == "daily" and daily is not None else mode


def lower_is_better(board: str) -> bool:
    return board != "endless"


def key(board: str) -> str:
    return f"lb:{board}"


async def submit(board: str, player: str, name: str, score: float) -> tuple[int, int, float]:
    """Record a score (keeping the player's best). Returns (rank 1-based, total, percentile)."""
    s = get_settings()
    ttl = s.daily_board_ttl_seconds if board.startswith("daily-") else 0
    r = get_redis()
    await r.hset(NAMES, player, name)
    await best_score(key(board), player, score, lower_is_better(board), ttl)
    _cache.pop((board, 10), None)
    return await rank_of(board, player)


async def rank_of(board: str, player: str) -> tuple[int, int, float]:
    r = get_redis()
    async with r.pipeline(transaction=False) as p:
        if lower_is_better(board):
            p.zrank(key(board), player)
        else:
            p.zrevrank(key(board), player)
        p.zcard(key(board))
        idx, total = await p.execute()
    if idx is None:
        return 0, int(total), 0.0
    rank = int(idx) + 1
    total = int(total)
    percentile = 100.0 * (1 - (rank - 1) / max(1, total))
    return rank, total, round(percentile, 2)


async def top(board: str, limit: int = 10, player: str | None = None) -> Leaderboard:
    r = get_redis()
    now = time.monotonic()
    cached = _cache.get((board, limit))
    if cached and now - cached[0] < CACHE_TTL:
        rows, total = cached[1], cached[2]
    else:
        async with r.pipeline(transaction=False) as p:
            if lower_is_better(board):
                p.zrange(key(board), 0, limit - 1, withscores=True)
            else:
                p.zrevrange(key(board), 0, limit - 1, withscores=True)
            p.zcard(key(board))
            raw, total = await p.execute()
        rows = [(m, float(sc)) for m, sc in raw]
        total = int(total)
        _cache[(board, limit)] = (now, rows, total)

    names = await r.hmget(NAMES, [m for m, _ in rows]) if rows else []
    entries = [
        LeaderboardEntry(rank=i + 1, name=n or "night_mod", score=sc, player=m)
        for i, ((m, sc), n) in enumerate(zip(rows, names, strict=False))
    ]
    me = None
    if player:
        rank, _, _ = await rank_of(board, player)
        if rank:
            sc = await r.zscore(key(board), player)
            nm = await r.hget(NAMES, player)
            me = LeaderboardEntry(rank=rank, name=nm or "night_mod", score=float(sc or 0), player=player)
    return Leaderboard(board=board, total=total, entries=entries, me=me)
