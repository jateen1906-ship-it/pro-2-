"""Leaderboards, live counters (REST + WebSocket) and telemetry intake."""

import asyncio
import contextlib
import time

import structlog
from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect, status
from fastapi.responses import Response

from .. import leaderboard
from ..config import get_settings
from ..deps import rate_limit
from ..events import TOPIC_TELEMETRY, bus
from ..metrics import WS_CLIENTS
from ..redis_client import get_redis
from ..schemas import Leaderboard, LiveStats, TelemetryIn

router = APIRouter(tags=["stats"])
log = structlog.get_logger()

ONLINE = "online"
ONLINE_WINDOW = 120


async def touch_presence(player: str) -> None:
    await get_redis().zadd(ONLINE, {player: time.time()})


async def live_stats() -> LiveStats:
    r = get_redis()
    now = time.time()
    async with r.pipeline(transaction=False) as p:
        p.get("stats:moderated")
        p.zremrangebyscore(ONLINE, 0, now - ONLINE_WINDOW)
        p.zcard(ONLINE)
        moderated, _, online = await p.execute()
    return LiveStats(moderated=get_settings().moderated_base + int(moderated or 0), online=int(online))


@router.get("/leaderboard/{board}", response_model=Leaderboard, dependencies=[Depends(rate_limit("read"))])
async def get_leaderboard(
    board: str,
    response: Response,
    limit: int = Query(10, ge=1, le=100),
    player: str | None = Query(None, max_length=64),
) -> Leaderboard:
    if not (board in {"story", "speedrun", "endless", "quick"} or (board.startswith("daily-") and board[6:].isdigit())):
        board = "story"
    response.headers["Cache-Control"] = "private, max-age=5" if player else "public, max-age=5"
    return await leaderboard.top(board, limit, player)


@router.get("/stats/live", response_model=LiveStats, dependencies=[Depends(rate_limit("read"))])
async def get_live(response: Response) -> LiveStats:
    response.headers["Cache-Control"] = "public, max-age=3"
    return await live_stats()


@router.post("/telemetry", status_code=status.HTTP_202_ACCEPTED, dependencies=[Depends(rate_limit("telemetry"))])
async def telemetry(body: TelemetryIn) -> Response:
    if body.events:
        await bus.publish(
            TOPIC_TELEMETRY,
            {
                "session_id": body.session_id,
                "player_id": body.player_id,
                "events": [e.model_dump() for e in body.events],
            },
            key=body.session_id,
        )
    return Response(status_code=status.HTTP_202_ACCEPTED)


class LiveHub:
    """
    Local fan-out: one loop per API instance reads the counters every couple of seconds and pushes
    them to every socket connected to *this* instance — Redis load is O(instances), not O(clients).
    """

    def __init__(self) -> None:
        self.clients: set[WebSocket] = set()
        self._task: asyncio.Task | None = None
        self.last: LiveStats | None = None

    def start(self) -> None:
        if self._task is None:
            self._task = asyncio.create_task(self._run(), name="live-hub")

    async def stop(self) -> None:
        if self._task:
            self._task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._task
            self._task = None

    async def _run(self) -> None:
        interval = get_settings().live_broadcast_interval
        while True:
            await asyncio.sleep(interval)
            if not self.clients:
                continue
            try:
                self.last = await live_stats()
            except Exception as exc:
                log.warning("live.stats_failed", error=str(exc))
                continue
            payload = self.last.model_dump_json()
            clients = list(self.clients)
            # Concurrent fan-out: one slow socket must not delay everyone else's frame.
            results = await asyncio.gather(
                *(asyncio.wait_for(ws.send_text(payload), timeout=1) for ws in clients), return_exceptions=True
            )
            for ws, result in zip(clients, results, strict=True):
                if isinstance(result, BaseException):
                    self.clients.discard(ws)
            WS_CLIENTS.set(len(self.clients))


hub = LiveHub()


@router.websocket("/live")
async def live_socket(ws: WebSocket) -> None:
    await ws.accept()
    if len(hub.clients) >= get_settings().live_max_clients:
        # Shed load: the client falls back to cached REST polling (1013 = try again later).
        await ws.close(code=1013)
        return
    hub.clients.add(ws)
    WS_CLIENTS.set(len(hub.clients))
    try:
        await ws.send_text((hub.last or await live_stats()).model_dump_json())
        while True:
            # Clients may send a heartbeat ("ping" or a player id); anything else is ignored.
            msg = await ws.receive_text()
            if msg and msg != "ping" and len(msg) <= 64:
                await touch_presence(msg)
    except WebSocketDisconnect:
        pass
    finally:
        hub.clients.discard(ws)
        WS_CLIENTS.set(len(hub.clients))
