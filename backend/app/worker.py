"""
Background worker: consumes run + telemetry events and writes them to Postgres in batches.

Sources, in parallel:
  * Kafka topics ``qz.runs`` / ``qz.telemetry`` (consumer group ``qz-worker``; scale by partitions)
  * Redis Streams fallback ``qz:fallback:<topic>`` (consumer group, XREADGROUP + XACK) for events
    published while Kafka was unreachable.
Handlers are idempotent (upserts keyed by run id), so at-least-once delivery is safe.

Run with:  python -m app.worker
"""

import asyncio
import contextlib
import signal
import time
from collections import Counter
from datetime import UTC, datetime
from typing import Any

import orjson
import structlog
from sqlalchemy import select

from . import db
from .config import get_settings
from .events import TOPIC_RUNS, TOPIC_TELEMETRY, TOPICS, fallback_stream
from .main import configure_logging
from .redis_client import close_redis, get_redis

log = structlog.get_logger()
GROUP = "qz-worker"


async def handle_runs(events: list[dict[str, Any]]) -> None:
    async with db.sessions()() as s, s.begin():
        for e in events:
            run_id = e["run_id"]
            row = (await s.execute(select(db.Run).where(db.Run.id == run_id))).scalar_one_or_none()
            player = (await s.execute(select(db.Player).where(db.Player.id == e["player_id"]))).scalar_one_or_none()
            now = datetime.now(UTC)
            if player is None:
                player = db.Player(id=e["player_id"], name=e.get("name", "night_mod"), runs=0)
                s.add(player)
            player.name = e.get("name", player.name)
            player.last_seen = now
            if row is None:
                row = db.Run(
                    id=run_id,
                    player_id=e["player_id"],
                    mode=e["mode"],
                    seed=int(e["seed"]),
                    daily=e.get("daily"),
                    started_at=datetime.fromtimestamp(e.get("issued", e["ts"]), UTC),
                )
                s.add(row)
            if e["type"] == "run.finished" and row.status != "finished":
                rep = e["report"]
                row.status = "finished"
                row.finished_at = datetime.fromtimestamp(e["ts"], UTC)
                row.result = rep["result"]
                row.seconds = rep["seconds"]
                row.cleared = rep["cleared"]
                row.caught = rep["caught"]
                row.escaped = rep["escaped"]
                row.accuracy = rep["accuracy"]
                row.ending = rep.get("ending")
                row.accepted = e["accepted"]
                row.flags = e["flags"]
                row.share_id = e["share_id"]
                row.report = rep
                player.runs = (player.runs or 0) + 1


async def handle_telemetry(events: list[dict[str, Any]]) -> None:
    counts: Counter[tuple[str, str]] = Counter()
    for batch in events:
        for ev in batch.get("events", []):
            ts = (ev.get("ts") or batch["ts"] * 1000) / 1000
            day = datetime.fromtimestamp(ts, UTC).strftime("%Y-%m-%d")
            counts[(day, ev["name"])] += 1
    if not counts:
        return
    # Hot counters for dashboards…
    r = get_redis()
    async with r.pipeline(transaction=False) as p:
        for (day, name), n in counts.items():
            p.hincrby(f"tm:{day}", name, n)
            p.expire(f"tm:{day}", 40 * 86400)
        await p.execute()
    # …and a durable daily roll-up.
    async with db.sessions()() as s, s.begin():
        for (day, name), n in counts.items():
            row = await s.get(db.TelemetryDaily, (day, name))
            if row is None:
                s.add(db.TelemetryDaily(day=day, event=name, count=n))
            else:
                row.count += n


HANDLERS = {TOPIC_RUNS: handle_runs, TOPIC_TELEMETRY: handle_telemetry}


async def dispatch(topic: str, events: list[dict[str, Any]]) -> None:
    if events:
        await HANDLERS[topic](events)


async def drain_redis_once(consumer: str, block_ms: int = 2000, count: int = 500) -> int:
    """Process one batch from every fallback stream. Returns events handled."""
    r = get_redis()
    handled = 0
    for topic in TOPICS:
        stream = fallback_stream(topic)
        with contextlib.suppress(Exception):
            await r.xgroup_create(stream, GROUP, id="0", mkstream=True)
        resp = await r.xreadgroup(GROUP, consumer, {stream: ">"}, count=count, block=block_ms // len(TOPICS))
        for _stream, messages in resp or []:
            ids = [mid for mid, _ in messages]
            events = [orjson.loads(fields["v"]) for _, fields in messages]
            await dispatch(topic, events)
            if ids:
                await r.xack(stream, GROUP, *ids)
                handled += len(ids)
    return handled


async def redis_loop(stop: asyncio.Event) -> None:
    consumer = f"{get_settings().instance}-redis"
    while not stop.is_set():
        try:
            await drain_redis_once(consumer)
        except Exception as exc:
            log.warning("worker.redis_error", error=str(exc))
            await asyncio.sleep(2)


async def kafka_loop(stop: asyncio.Event) -> None:
    s = get_settings()
    if not s.kafka_bootstrap:
        return
    from aiokafka import AIOKafkaConsumer

    while not stop.is_set():
        consumer = AIOKafkaConsumer(
            *TOPICS,
            bootstrap_servers=s.kafka_bootstrap,
            group_id=GROUP,
            enable_auto_commit=False,
            auto_offset_reset="earliest",
            max_poll_records=500,
        )
        try:
            await consumer.start()
            log.info("worker.kafka_connected")
            while not stop.is_set():
                batches = await consumer.getmany(timeout_ms=1000, max_records=500)
                for tp, msgs in batches.items():
                    await dispatch(tp.topic, [orjson.loads(m.value) for m in msgs])
                if batches:
                    await consumer.commit()
        except Exception as exc:
            log.warning("worker.kafka_error", error=str(exc))
            await asyncio.sleep(5)
        finally:
            with contextlib.suppress(Exception):
                await consumer.stop()


async def main() -> None:
    s = get_settings()
    configure_logging(s.log_level)
    await db.create_all()
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        with contextlib.suppress(NotImplementedError):
            loop.add_signal_handler(sig, stop.set)
    log.info("worker.started", kafka=bool(s.kafka_bootstrap), at=time.time())
    await asyncio.gather(redis_loop(stop), kafka_loop(stop))
    await close_redis()
    await db.dispose()


if __name__ == "__main__":
    asyncio.run(main())
