"""Redis connection pool + server-side Lua scripts (atomic, one round trip each)."""

import time

import redis.asyncio as aioredis

from .config import get_settings

_client: aioredis.Redis | None = None

# Token bucket: KEYS[1]=bucket, ARGV = capacity, refill_per_sec, now_ms, cost.
# Returns {allowed (0/1), tokens_left, retry_after_ms}.
TOKEN_BUCKET = """
local cap = tonumber(ARGV[1])
local rate = tonumber(ARGV[2])
local now = tonumber(ARGV[3])
local cost = tonumber(ARGV[4])
local b = redis.call('HMGET', KEYS[1], 't', 'ts')
local tokens = tonumber(b[1])
local ts = tonumber(b[2])
if tokens == nil then tokens = cap; ts = now end
tokens = math.min(cap, tokens + (now - ts) / 1000 * rate)
local allowed = 0
local retry = 0
if tokens >= cost then
  tokens = tokens - cost
  allowed = 1
else
  retry = math.ceil((cost - tokens) / rate * 1000)
end
redis.call('HSET', KEYS[1], 't', tokens, 'ts', now)
redis.call('PEXPIRE', KEYS[1], math.ceil(cap / rate * 1000) + 1000)
return {allowed, math.floor(tokens), retry}
"""

# Keep the better score only (lower is better for time boards, higher for endless).
# KEYS[1]=board ARGV = member, score, lower_is_better(1/0), ttl_seconds (0 = none)
# Returns {improved (0/1), best_score_as_string}
BEST_SCORE = """
local cur = redis.call('ZSCORE', KEYS[1], ARGV[1])
local s = tonumber(ARGV[2])
local improved = 0
if cur == false then
  improved = 1
elseif ARGV[3] == '1' and s < tonumber(cur) then
  improved = 1
elseif ARGV[3] == '0' and s > tonumber(cur) then
  improved = 1
end
if improved == 1 then
  redis.call('ZADD', KEYS[1], s, ARGV[1])
  cur = ARGV[2]
end
local ttl = tonumber(ARGV[4])
if ttl > 0 then redis.call('EXPIRE', KEYS[1], ttl) end
return {improved, tostring(cur)}
"""


def get_redis() -> aioredis.Redis:
    global _client
    if _client is None:
        s = get_settings()
        _client = aioredis.from_url(
            s.redis_url,
            decode_responses=True,
            max_connections=s.redis_max_connections,
            health_check_interval=30,
            socket_keepalive=True,
        )
    return _client


def set_redis(client: aioredis.Redis | None) -> None:
    """Tests inject fakeredis here."""
    global _client
    _client = client


async def close_redis() -> None:
    global _client
    if _client is not None:
        await _client.aclose()
        _client = None


async def take_token(key: str, capacity: int, rate: float, cost: int = 1) -> tuple[bool, int, int]:
    r = get_redis()
    res = await r.eval(TOKEN_BUCKET, 1, key, capacity, rate, int(time.time() * 1000), cost)
    return bool(int(res[0])), int(res[1]), int(res[2])


async def best_score(board: str, member: str, score: float, lower_is_better: bool, ttl: int = 0) -> tuple[bool, float]:
    r = get_redis()
    res = await r.eval(BEST_SCORE, 1, board, member, score, "1" if lower_is_better else "0", ttl)
    return bool(int(res[0])), float(res[1])
