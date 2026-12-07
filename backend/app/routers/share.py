"""Share pages (/s/<id>) with Open Graph tags and their cached PNG cards."""

import asyncio
import html
import re
from urllib.parse import urlencode

import orjson
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse, Response

from ..config import get_settings
from ..metrics import CARD_RENDERS
from ..redis_client import get_redis
from ..share_card import render

api_router = APIRouter(tags=["share"])
page_router = APIRouter(tags=["share"])

ID = re.compile(r"^[A-Za-z0-9]{6,16}$")


async def _report(sid: str) -> dict:
    if not ID.match(sid):
        raise HTTPException(404, "not found")
    raw = await get_redis().get(f"share:{sid}")
    if not raw:
        raise HTTPException(404, "not found")
    return orjson.loads(raw)


@api_router.get("/share/{sid}.png")
async def share_png(sid: str) -> Response:
    r = get_redis()
    cache_key = f"sharepng:{sid}"
    cached = await r.get(cache_key)
    if cached is None:
        report = await _report(sid)
        # Pillow is CPU-bound: keep it off the event loop.
        png = await asyncio.to_thread(render, report, str(report.get("name", "night_mod")))
        await r.set(cache_key, png.hex(), ex=86400)
        CARD_RENDERS.inc()
    else:
        png = bytes.fromhex(cached)
    return Response(png, media_type="image/png", headers={"Cache-Control": "public, max-age=86400, immutable"})


@page_router.get("/s/{sid}", response_class=HTMLResponse)
async def share_page(sid: str, request: Request) -> HTMLResponse:
    report = await _report(sid)
    s = get_settings()
    site = s.site_url.rstrip("/")
    caught, escaped = int(report.get("caught", 0)), int(report.get("escaped", 0))
    if report.get("result") == "cleared":
        secs = round(float(report.get("seconds", 0)))
        desc = f"Cleared 100,000 posts in {secs // 60}m {secs % 60:02d}s · {caught}/{caught + escaped} mimics caught."
    elif report.get("result") == "endless":
        desc = f"Held an endless shift for {int(report.get('cleared', 0)):,} posts."
    else:
        desc = "The queue won this time. Can you clear it?"
    title = f"{html.escape(str(report.get('name', 'night_mod')))}'s QUEUE ZERO shift"
    # The card is served by this API, which may live on a different origin than the static site.
    img = f"{str(request.base_url).rstrip('/')}/api/v1/share/{sid}.png"
    # Landing on the game with the challenge pre-filled: "night_mod cleared Daily #341 in 31:40. Beat it."
    challenge = {"ref": "share", "vs": str(report.get("name", "night_mod"))[:24], "m": str(report.get("mode", "story"))}
    if report.get("daily"):
        challenge["d"] = str(report["daily"])
    if report.get("result") == "cleared":
        challenge["t"] = str(round(float(report.get("seconds", 0))))
    elif report.get("result") == "endless":
        challenge["c"] = str(int(report.get("cleared", 0)))
    target = html.escape(f"{site}/?{urlencode(challenge)}", quote=True)
    body = f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>{title}</title>
<meta name="description" content="{html.escape(desc)}">
<meta property="og:type" content="website"><meta property="og:title" content="{title}">
<meta property="og:description" content="{html.escape(desc)}"><meta property="og:image" content="{img}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0; url={target}">
<style>body{{background:#07090d;color:#e8ecf5;font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0}}</style>
</head><body><a href="{target}" style="color:#5cf2b5">Play QUEUE ZERO →</a></body></html>"""
    return HTMLResponse(body, headers={"Cache-Control": "public, max-age=3600"})
