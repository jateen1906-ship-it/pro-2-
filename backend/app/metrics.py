"""Prometheus instruments (scraped at /metrics)."""

from prometheus_client import Counter, Gauge, Histogram

REQUESTS = Counter("qz_http_requests_total", "HTTP requests", ["method", "route", "status"])
LATENCY = Histogram(
    "qz_http_request_seconds",
    "HTTP latency",
    ["method", "route"],
    buckets=(0.002, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5),
)
RUNS_STARTED = Counter("qz_runs_started_total", "Runs started", ["mode"])
RUNS_FINISHED = Counter("qz_runs_finished_total", "Runs finished", ["mode", "result", "accepted"])
CHEAT_FLAGS = Counter("qz_anticheat_flags_total", "Anti-cheat flags raised", ["flag"])
RATE_LIMITED = Counter("qz_rate_limited_total", "Requests rejected by rate limiting", ["bucket"])
EVENTS_PUBLISHED = Counter("qz_events_published_total", "Events published", ["topic", "transport"])
WS_CLIENTS = Gauge("qz_ws_clients", "Connected live-counter websockets")
CARD_RENDERS = Counter("qz_share_card_renders_total", "Share cards rendered (cache misses)")
