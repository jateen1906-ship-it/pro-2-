"""Run lifecycle: ticket → (play offline-capable) → finish with idempotent submission."""

import time
import uuid

import orjson
import structlog
from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from sqlalchemy import select

from .. import anticheat, leaderboard
from ..config import get_settings
from ..db import Run, sessions
from ..deps import rate_limit
from ..events import TOPIC_RUNS, bus
from ..metrics import CHEAT_FLAGS, RUNS_FINISHED, RUNS_STARTED
from ..redis_client import get_redis
from ..schemas import FinishIn, FinishOut, RunTicket, StartRunIn
from ..security import issue_token, share_id, verify_token
from ..seeds import seed_for
from .stats import touch_presence

router = APIRouter(prefix="/runs", tags=["runs"])
log = structlog.get_logger()

IDEMPOTENCY_TTL = 24 * 3600


def run_key(run_id: str) -> str:
    return f"run:{run_id}"


@router.post("", response_model=RunTicket, dependencies=[Depends(rate_limit("runs"))])
async def start_run(body: StartRunIn) -> RunTicket:
    s = get_settings()
    seed, daily = seed_for(body.mode)
    run_id = uuid.uuid4().hex
    issued = int(time.time())
    token = issue_token(run_id, seed, body.mode, body.player_id, issued)
    r = get_redis()
    async with r.pipeline(transaction=False) as p:
        p.hset(
            run_key(run_id),
            mapping={"player": body.player_id, "mode": body.mode, "seed": seed, "daily": daily or "", "issued": issued},
        )
        p.expire(run_key(run_id), s.run_ttl_seconds)
        p.pfadd(f"hll:players:{time.strftime('%Y-%m-%d', time.gmtime())}", body.player_id)
        await p.execute()
    await touch_presence(body.player_id)
    await bus.publish(
        TOPIC_RUNS,
        {
            "type": "run.started",
            "run_id": run_id,
            "player_id": body.player_id,
            "name": body.name,
            "mode": body.mode,
            "seed": seed,
            "daily": daily,
            "issued": issued,
            "client_version": body.client_version,
        },
        key=body.player_id,
    )
    RUNS_STARTED.labels(mode=body.mode).inc()
    return RunTicket(run_id=run_id, seed=seed, token=token, daily=daily)


async def _load_ticket(run_id: str) -> dict | None:
    data = await get_redis().hgetall(run_key(run_id))
    if data:
        return data
    # Redis TTL expired (very long shift) — fall back to the system of record.
    try:
        async with sessions()() as db:
            row = (await db.execute(select(Run).where(Run.id == run_id))).scalar_one_or_none()
    except Exception:
        return None
    if row is None:
        return None
    return {
        "player": row.player_id,
        "mode": row.mode,
        "seed": str(row.seed),
        "daily": str(row.daily or ""),
        "issued": str(int(row.started_at.timestamp())),
    }


@router.post("/{run_id}/finish", response_model=FinishOut, dependencies=[Depends(rate_limit("finish"))])
async def finish_run(
    run_id: str,
    body: FinishIn,
    request: Request,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key", max_length=80),
) -> FinishOut:
    r = get_redis()
    idem = f"idem:{idempotency_key or f'finish-{run_id}'}"
    # Claim the key; a concurrent duplicate sees "pending" and gets 409, a later retry gets the stored answer.
    claimed = await r.set(idem, "pending", nx=True, ex=IDEMPOTENCY_TTL)
    if not claimed:
        stored = await r.get(idem)
        if stored and stored != "pending":
            return FinishOut.model_validate(orjson.loads(stored))
        raise HTTPException(status.HTTP_409_CONFLICT, "submission in progress")

    try:
        out = await _finish(run_id, body)
    except Exception:
        await r.delete(idem)
        raise
    await r.set(idem, orjson.dumps(out.model_dump()).decode(), ex=IDEMPOTENCY_TTL)
    return out


async def _finish(run_id: str, body: FinishIn) -> FinishOut:
    s = get_settings()
    r = get_redis()
    ticket = await _load_ticket(run_id)
    if ticket is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "unknown run")
    mode, seed, player = ticket["mode"], int(ticket["seed"]), ticket["player"]
    daily = int(ticket["daily"]) if ticket.get("daily") else None
    if player != body.player_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "not your run")
    issued = verify_token(body.token, run_id, seed, mode, player)
    if issued is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "bad token")

    rep = body.report
    verdict = anticheat.check(rep, mode=mode, issued_at=issued, now=time.time())
    for f in verdict.flags:
        CHEAT_FLAGS.labels(flag=f).inc()

    rank: int | None = None
    total = 0
    percentile: float | None = None
    board = leaderboard.board_for(mode, daily)
    ranked = verdict.accepted and (rep.result == "cleared" or (mode == "endless" and rep.result == "endless"))
    if ranked:
        score = float(rep.cleared) if board == "endless" else round(rep.seconds, 2)
        rank, total, percentile = await leaderboard.submit(board, player, body.name, score)
    else:
        _, total, _ = await leaderboard.rank_of(board, player)

    sid = share_id()
    report = {**rep.model_dump(), "daily": daily, "name": body.name}
    async with r.pipeline(transaction=False) as p:
        p.set(f"share:{sid}", orjson.dumps(report).decode(), ex=s.share_ttl_seconds)
        p.incrby("stats:moderated", int(min(rep.cleared, 10_000_000)))
        p.delete(run_key(run_id))
        await p.execute()
    await touch_presence(player)

    await bus.publish(
        TOPIC_RUNS,
        {
            "type": "run.finished",
            "run_id": run_id,
            "player_id": player,
            "name": body.name,
            "mode": mode,
            "seed": seed,
            "daily": daily,
            "accepted": verdict.accepted,
            "flags": verdict.flags,
            "share_id": sid,
            "report": rep.model_dump(),
        },
        key=player,
    )
    RUNS_FINISHED.labels(mode=mode, result=rep.result, accepted=str(verdict.accepted).lower()).inc()
    log.info(
        "run.finished", run_id=run_id, mode=mode, result=rep.result, accepted=verdict.accepted, flags=verdict.flags
    )
    return FinishOut(
        accepted=verdict.accepted, rank=rank, total=total, percentile=percentile, share_id=sid, flags=verdict.flags
    )
