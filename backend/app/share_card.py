"""Server-rendered 1200×630 share cards (Open Graph image for /s/<id> links)."""

import io
from functools import lru_cache

from PIL import Image, ImageDraw, ImageFont

BG = (7, 9, 13)
RAISED = (21, 28, 43)
TEXT = (232, 236, 245)
SECONDARY = (141, 151, 175)
MUTED = (84, 94, 119)
APPROVE = (92, 242, 181)
DELETE = (255, 84, 112)
QUARANTINE = (167, 139, 250)
WARNING = (255, 181, 71)
INFO = (92, 200, 255)
BLOCKS = {"clean": APPROVE, "caught": QUARANTINE, "escaped": DELETE, "breach": WARNING, "empty": (28, 35, 51)}

_FONT_CANDIDATES = {
    "bold": ["DejaVuSans-Bold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "arialbd.ttf"],
    "mono": ["DejaVuSansMono-Bold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf", "consolab.ttf"],
}


@lru_cache(maxsize=32)
def font(kind: str, size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for path in _FONT_CANDIDATES[kind]:
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    return ImageFont.load_default(size=size)


def _duration(seconds: float) -> str:
    total = max(0, round(seconds))
    h, rem = divmod(total, 3600)
    m, s = divmod(rem, 60)
    return f"{h}h {m}m {s:02d}s" if h else f"{m}m {s:02d}s"


def render(report: dict, name: str) -> bytes:
    img = Image.new("RGB", (1200, 630), BG)
    d = ImageDraw.Draw(img)
    # Soft vertical gradient
    for y in range(630):
        t = y / 630
        d.line([(0, y), (1200, y)], fill=tuple(int(BG[i] + (RAISED[i] - BG[i]) * t) for i in range(3)))
    d.text((860, 250), "0", font=font("mono", 420), fill=(18, 23, 33))

    mode = report.get("mode", "story")
    daily = report.get("daily")
    label = f"daily shift #{daily}" if mode == "daily" and daily else ("night shift" if mode == "story" else mode)
    d.text((72, 70), "QUEUE ZERO · SHIFT REPORT", font=font("bold", 24), fill=APPROVE)
    d.text((72, 106), f"{label} · {name}", font=font("mono", 22), fill=SECONDARY)

    result = report.get("result")
    if result == "endless":
        title, value, tone = "Endless shift", f"{report.get('cleared', 0):,}", INFO
    elif result == "breach":
        title, value, tone = "System lost", f"{report.get('cleared', 0):,} cleared", DELETE
    else:
        title, value, tone = "Shift cleared", _duration(float(report.get("seconds", 0))), APPROVE
    d.text((72, 180), title, font=font("bold", 54), fill=TEXT)
    d.text((72, 250), value, font=font("mono", 92), fill=tone)

    caught, escaped = int(report.get("caught", 0)), int(report.get("escaped", 0))
    stats = [
        ("MIMICS CAUGHT", f"{caught}/{caught + escaped}"),
        ("ACCURACY", f"{float(report.get('accuracy', 0)) * 100:.1f}%"),
        ("PEAK RATE", f"{round(float(report.get('peak_rate', 0))):,}/s"),
        ("ENDING", f"{report['ending']}/3" if report.get("ending") else "—"),
    ]
    for i, (k, v) in enumerate(stats):
        x = 72 + i * 270
        d.text((x, 385), k, font=font("bold", 16), fill=MUTED)
        d.text((x, 410), v, font=font("mono", 36), fill=TEXT)

    for i, b in enumerate(report.get("blocks", ["empty"] * 10)[:10]):
        x = 72 + i * 106
        d.rounded_rectangle([x, 490, x + 92, 562], radius=12, fill=BLOCKS.get(b, BLOCKS["empty"]))

    buf = io.BytesIO()
    img.save(buf, "PNG", optimize=True)
    return buf.getvalue()
