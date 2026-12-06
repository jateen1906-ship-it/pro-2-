import os

os.environ["QZ_KAFKA_BOOTSTRAP"] = ""
os.environ["QZ_DATABASE_URL"] = "sqlite+aiosqlite:///:memory:"
os.environ["QZ_SECRET_KEY"] = "test-secret"
os.environ["QZ_MIN_CLEAR_SECONDS"] = "600"

import fakeredis
import pytest
from httpx import ASGITransport, AsyncClient

from app import db, leaderboard
from app.redis_client import set_redis


@pytest.fixture
async def redis():
    client = fakeredis.FakeAsyncRedis(decode_responses=True)
    set_redis(client)
    leaderboard._cache.clear()
    yield client
    await client.flushall()
    set_redis(None)


@pytest.fixture
async def client(redis):
    from app.main import create_app

    await db.dispose()
    await db.create_all()
    app = create_app()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    await db.dispose()
