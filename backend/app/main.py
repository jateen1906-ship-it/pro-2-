"""QUEUE ZERO API — application factory."""

import asyncio
import contextlib
import logging
import time
import uuid
from contextlib import asynccontextmanager

import structlog
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse, PlainTextResponse, Response
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest
from sqlalchemy import text

from . import db
from .config import get_settings
from .events import bus
from .metrics import LATENCY, REQUESTS
from .redis_client import close_redis, get_redis
from .routers import runs, share, stats


def configure_logging(level: str) -> None:
    logging.basicConfig(format="%(message)s", level=level)
    structlog.configure(
        processors=[
            structlog.contextvars.merge_contextvars,
            structlog.processors.add_log_level,
            structlog.processors.TimeStamper(fmt="iso", utc=True),
            structlog.processors.JSONRenderer(),
        ],
        wrapper_class=structlog.make_filtering_bound_logger(logging.getLevelName(level)),
        cache_logger_on_first_use=True,
    )


@asynccontextmanager
async def lifespan(app: FastAPI):
    s = get_settings()
    configure_logging(s.log_level)
    await bus.start()
    stats.hub.start()
    worker_stop = asyncio.Event()
    worker_task: asyncio.Task | None = None
    if s.embedded_worker:
        from .worker import redis_loop  # local import: worker imports this module

        await db.create_all()
        worker_task = asyncio.create_task(redis_loop(worker_stop), name="embedded-worker")
    structlog.get_logger().info("api.started", instance=s.instance, env=s.env, embedded_worker=s.embedded_worker)
    yield
    worker_stop.set()
    if worker_task:
        worker_task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await worker_task
    await stats.hub.stop()
    await bus.stop()
    await close_redis()
    await db.dispose()


def create_app() -> FastAPI:
    s = get_settings()
    app = FastAPI(
        title="QUEUE ZERO API",
        version="1.0.0",
        lifespan=lifespan,
        docs_url="/api/docs" if s.env != "prod" else None,
        openapi_url="/api/openapi.json" if s.env != "prod" else None,
    )
    app.add_middleware(GZipMiddleware, minimum_size=1024)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=s.cors_origins,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type", "Idempotency-Key"],
        max_age=86400,
    )

    @app.middleware("http")
    async def observe(request: Request, call_next):
        rid = request.headers.get("x-request-id") or uuid.uuid4().hex[:16]
        structlog.contextvars.bind_contextvars(request_id=rid)
        start = time.perf_counter()
        status = 500
        try:
            response = await call_next(request)
            status = response.status_code
            response.headers["x-request-id"] = rid
            response.headers["x-served-by"] = s.instance
            response.headers.setdefault("x-content-type-options", "nosniff")
            response.headers.setdefault("referrer-policy", "strict-origin-when-cross-origin")
            return response
        finally:
            route = request.scope.get("route")
            path = getattr(route, "path", "unmatched")
            LATENCY.labels(request.method, path).observe(time.perf_counter() - start)
            REQUESTS.labels(request.method, path, str(status)).inc()
            structlog.contextvars.clear_contextvars()

    api = "/api/v1"
    app.include_router(runs.router, prefix=api)
    app.include_router(stats.router, prefix=api)
    app.include_router(share.api_router, prefix=api)
    app.include_router(share.page_router)

    @app.get("/healthz", include_in_schema=False)
    async def healthz() -> PlainTextResponse:
        return PlainTextResponse("ok")

    @app.get("/readyz", include_in_schema=False)
    async def readyz() -> Response:
        checks: dict[str, str] = {}
        try:
            await get_redis().ping()
            checks["redis"] = "ok"
        except Exception as exc:
            checks["redis"] = f"fail: {exc}"
        try:
            async with db.get_engine().connect() as conn:
                await conn.execute(text("SELECT 1"))
            checks["db"] = "ok"
        except Exception as exc:
            checks["db"] = f"fail: {exc}"
        checks["kafka"] = "open-circuit" if bus.breaker.open else ("ok" if bus._producer else "fallback")
        # Redis is the only hard dependency of the request path; Postgres/Kafka degrade gracefully.
        ok = checks["redis"] == "ok"
        return JSONResponse(checks, status_code=200 if ok else 503)

    @app.get("/metrics", include_in_schema=False)
    async def metrics() -> Response:
        return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)

    return app


app = create_app()
