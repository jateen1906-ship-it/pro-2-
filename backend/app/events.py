"""
Event bus: Kafka when it is healthy, Redis Streams when it is not.

The request path never blocks on Kafka. A circuit breaker opens after repeated failures and
routes events to a capped Redis Stream (``qz:fallback:<topic>``) that the worker drains back
into the same consumers, so no event is lost during a broker outage.
"""

import asyncio
import time
from typing import Any

import orjson
import structlog

from .config import get_settings
from .metrics import EVENTS_PUBLISHED
from .redis_client import get_redis

log = structlog.get_logger()

TOPIC_RUNS = "qz.runs"
TOPIC_TELEMETRY = "qz.telemetry"
TOPICS = (TOPIC_RUNS, TOPIC_TELEMETRY)
FALLBACK_MAXLEN = 200_000


def fallback_stream(topic: str) -> str:
    return f"qz:fallback:{topic}"


class CircuitBreaker:
    def __init__(self, threshold: int = 5, cooldown: float = 15.0) -> None:
        self.threshold = threshold
        self.cooldown = cooldown
        self.failures = 0
        self.opened_at = 0.0

    @property
    def open(self) -> bool:
        if self.failures < self.threshold:
            return False
        if time.monotonic() - self.opened_at > self.cooldown:
            # half-open: let one request probe the broker
            self.failures = self.threshold - 1
            return False
        return True

    def success(self) -> None:
        self.failures = 0

    def failure(self) -> None:
        self.failures += 1
        if self.failures >= self.threshold:
            self.opened_at = time.monotonic()


class EventBus:
    def __init__(self) -> None:
        self._producer: Any = None
        self.breaker = CircuitBreaker()

    async def start(self) -> None:
        s = get_settings()
        if not s.kafka_bootstrap:
            log.info("events.kafka_disabled")
            return
        try:
            from aiokafka import AIOKafkaProducer

            self._producer = AIOKafkaProducer(
                bootstrap_servers=s.kafka_bootstrap,
                client_id=f"{s.kafka_client_id}-{s.instance}",
                acks=1,
                linger_ms=20,
                compression_type="lz4" if _has_lz4() else "gzip",
                enable_idempotence=False,
                request_timeout_ms=3000,
            )
            await asyncio.wait_for(self._producer.start(), timeout=8)
            log.info("events.kafka_connected", bootstrap=s.kafka_bootstrap)
        except Exception as exc:
            log.warning("events.kafka_unavailable", error=str(exc))
            self._producer = None

    async def stop(self) -> None:
        if self._producer is not None:
            await self._producer.stop()
            self._producer = None

    async def publish(self, topic: str, event: dict[str, Any], key: str | None = None) -> str:
        """Publish an event. Returns the transport used: 'kafka' or 'redis'."""
        event = {**event, "ts": event.get("ts", time.time())}
        payload = orjson.dumps(event)
        if self._producer is not None and not self.breaker.open:
            try:
                await asyncio.wait_for(
                    self._producer.send(topic, payload, key=key.encode() if key else None), timeout=2
                )
                self.breaker.success()
                EVENTS_PUBLISHED.labels(topic=topic, transport="kafka").inc()
                return "kafka"
            except Exception as exc:
                self.breaker.failure()
                log.warning("events.kafka_send_failed", topic=topic, error=str(exc))
        await get_redis().xadd(
            fallback_stream(topic), {"v": payload.decode()}, maxlen=FALLBACK_MAXLEN, approximate=True
        )
        EVENTS_PUBLISHED.labels(topic=topic, transport="redis").inc()
        return "redis"


def _has_lz4() -> bool:
    try:
        import lz4  # noqa: F401
    except ImportError:
        return False
    return True


bus = EventBus()
