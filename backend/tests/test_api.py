import time

import pytest

from app import anticheat
from app.events import TOPIC_RUNS, fallback_stream
from app.schemas import ReportIn

PLAYER = "player-0001-abcdef"


def report(**over):
    base = dict(
        mode="story",
        result="cleared",
        seconds=1800.0,
        cleared=100_000,
        caught=40,
        escaped=2,
        accuracy=0.95,
        decisions=1000,
        mistakes=50,
        peak_rate=880.0,
        ending=1,
        restores=0,
        blocks=["clean", "caught", "caught", "caught", "escaped", "caught", "caught", "breach", "caught", "caught"],
        best_streak=120,
        splits=[300.0, 900.0, 1500.0],
    )
    base.update(over)
    return base


async def start(client, mode="story", player=PLAYER, name="night_mod"):
    res = await client.post("/api/v1/runs", json={"mode": mode, "player_id": player, "name": name})
    assert res.status_code == 200, res.text
    return res.json()


async def backdate(redis, run_id, seconds):
    """Pretend the ticket was issued `seconds` ago (re-sign token accordingly)."""
    from app.security import issue_token

    data = await redis.hgetall(f"run:{run_id}")
    issued = int(time.time()) - seconds
    await redis.hset(f"run:{run_id}", "issued", issued)
    return issue_token(run_id, int(data["seed"]), data["mode"], data["player"], issued)


async def test_health(client):
    assert (await client.get("/healthz")).text == "ok"
    ready = await client.get("/readyz")
    assert ready.status_code == 200
    assert ready.json()["redis"] == "ok"


async def test_start_run_issues_ticket_and_event(client, redis):
    t = await start(client, "daily")
    assert t["daily"] is not None and len(t["token"]) > 20
    assert await redis.xlen(fallback_stream(TOPIC_RUNS)) == 1


async def test_finish_ranks_and_is_idempotent(client, redis):
    t = await start(client)
    token = await backdate(redis, t["run_id"], 2000)
    body = {"token": token, "player_id": PLAYER, "name": "jules_42", "report": report()}
    headers = {"Idempotency-Key": f"finish-{t['run_id']}"}
    r1 = await client.post(f"/api/v1/runs/{t['run_id']}/finish", json=body, headers=headers)
    assert r1.status_code == 200, r1.text
    out = r1.json()
    assert out["accepted"] is True and out["rank"] == 1 and out["total"] == 1 and out["share_id"]
    r2 = await client.post(f"/api/v1/runs/{t['run_id']}/finish", json=body, headers=headers)
    assert r2.json() == out

    board = (await client.get("/api/v1/leaderboard/story", params={"player": PLAYER})).json()
    assert board["entries"][0]["name"] == "jules_42"
    assert board["me"]["rank"] == 1


async def test_leaderboard_keeps_best_time(client, redis):
    for secs in (2000.0, 1700.0, 1900.0):
        t = await start(client)
        token = await backdate(redis, t["run_id"], 2500)
        res = await client.post(
            f"/api/v1/runs/{t['run_id']}/finish",
            json={"token": token, "player_id": PLAYER, "report": report(seconds=secs)},
        )
        assert res.status_code == 200
    board = (await client.get("/api/v1/leaderboard/story")).json()
    assert board["total"] == 1 and board["entries"][0]["score"] == 1700.0


async def test_rejects_forged_token_and_foreign_player(client, redis):
    t = await start(client)
    bad = await client.post(
        f"/api/v1/runs/{t['run_id']}/finish", json={"token": "1.deadbeef", "player_id": PLAYER, "report": report()}
    )
    assert bad.status_code == 403
    other = await client.post(
        f"/api/v1/runs/{t['run_id']}/finish",
        json={"token": t["token"], "player_id": "someone-else-123", "report": report()},
    )
    assert other.status_code == 403


async def test_impossible_run_is_shared_but_not_ranked(client, redis):
    t = await start(client)  # issued just now: a 30-minute clear is impossible
    res = await client.post(
        f"/api/v1/runs/{t['run_id']}/finish", json={"token": t["token"], "player_id": PLAYER, "report": report()}
    )
    out = res.json()
    assert out["accepted"] is False and "clock_mismatch" in out["flags"]
    assert out["rank"] is None and out["share_id"]


async def test_share_card_and_page(client, redis):
    t = await start(client)
    token = await backdate(redis, t["run_id"], 2000)
    out = (
        await client.post(
            f"/api/v1/runs/{t['run_id']}/finish", json={"token": token, "player_id": PLAYER, "report": report()}
        )
    ).json()
    png = await client.get(f"/api/v1/share/{out['share_id']}.png")
    assert png.status_code == 200 and png.content[:8] == b"\x89PNG\r\n\x1a\n"
    page = await client.get(f"/s/{out['share_id']}")
    assert "og:image" in page.text and out["share_id"] in page.text
    assert "vs=night_mod" in page.text and "t=1800" in page.text and "m=story" in page.text
    assert (await client.get("/s/nope!!")).status_code == 404


async def test_live_stats_and_telemetry(client, redis):
    await start(client)
    live = (await client.get("/api/v1/stats/live")).json()
    assert live["online"] == 1 and live["moderated"] > 0
    res = await client.post(
        "/api/v1/telemetry",
        json={
            "session_id": "s1",
            "player_id": PLAYER,
            "events": [{"name": "run_start", "ts": 1, "props": {"mode": "story"}}],
        },
    )
    assert res.status_code == 202


async def test_rate_limit(client, redis, monkeypatch):
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "rl_runs", (2, 0.001))
    codes = [
        (await client.post("/api/v1/runs", json={"mode": "story", "player_id": PLAYER})).status_code for _ in range(4)
    ]
    assert codes[:2] == [200, 200] and codes[-1] == 429


def test_anticheat_flags():
    now = time.time()
    ok = anticheat.check(ReportIn(**report()), mode="story", issued_at=int(now - 2000), now=now)
    assert ok.accepted, ok.flags
    fast = anticheat.check(
        ReportIn(**report(seconds=300.0, splits=[100.0])), mode="story", issued_at=int(now - 400), now=now
    )
    assert "too_fast" in fast.flags and not fast.accepted
    bot = anticheat.check(
        ReportIn(**report(decisions=100_000, mistakes=5000)), mode="story", issued_at=int(now - 2000), now=now
    )
    assert "input_rate" in bot.flags
    # Quick Shift has its own (shorter) floor.
    quick = anticheat.check(
        ReportIn(**report(mode="quick", seconds=600.0, splits=[200.0])), mode="quick", issued_at=int(now - 700), now=now
    )
    assert quick.accepted, quick.flags
    too_quick = anticheat.check(
        ReportIn(**report(mode="quick", seconds=120.0, splits=[60.0])), mode="quick", issued_at=int(now - 200), now=now
    )
    assert "too_fast" in too_quick.flags


async def test_worker_persists_fallback_events(client, redis):
    from sqlalchemy import select

    from app import db
    from app.worker import drain_redis_once

    t = await start(client)
    token = await backdate(redis, t["run_id"], 2000)
    await client.post(
        f"/api/v1/runs/{t['run_id']}/finish", json={"token": token, "player_id": PLAYER, "report": report()}
    )
    await client.post(
        "/api/v1/telemetry", json={"session_id": "s1", "events": [{"name": "run_end", "ts": time.time() * 1000}]}
    )
    handled = await drain_redis_once("test", block_ms=10)
    assert handled == 3
    async with db.sessions()() as s:
        run = (await s.execute(select(db.Run).where(db.Run.id == t["run_id"]))).scalar_one()
        assert run.status == "finished" and run.accepted is True and run.cleared == 100_000
        tel = (await s.execute(select(db.TelemetryDaily))).scalars().all()
        assert sum(x.count for x in tel) == 1


@pytest.mark.parametrize("board", ["story", "daily-12", "endless", "quick", "../etc"])
async def test_leaderboard_board_names(client, board):
    res = await client.get(f"/api/v1/leaderboard/{board}")
    assert res.status_code in (200, 404)


async def test_quick_mode_ticket(client, redis):
    t = await start(client, mode="quick")
    assert t["daily"] is None and t["seed"] > 0
    res = await client.get("/api/v1/leaderboard/quick")
    assert res.status_code == 200
