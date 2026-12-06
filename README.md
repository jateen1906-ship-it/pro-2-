# QUEUE ZERO

**You are the last human content moderator on a dying social network. Clear 100,000 flagged posts before 6:00 AM — and don't let the mimics through.**

An incremental horror game for the browser: one ~30-minute night shift, three acts, a boss purge, three endings, a daily seeded shift and a Wordle-style share card.

![Title](docs/screens/01-title.png)

| Act I — Normal operations | Act II — Anomalies | Act III — System breakdown |
|---|---|---|
| ![Act I](docs/screens/02-act1.png) | ![Act II](docs/screens/03-act2.png) | ![Act III](docs/screens/04-act3.png) |

| Final choice | Shift report | Mobile |
|---|---|---|
| ![Final](docs/screens/05-final-choice.png) | ![Report](docs/screens/06-shift-report.png) | ![Mobile](docs/screens/07-mobile.png) |

*Screens are the Figma design comps; the shipped UI is built from the same tokens.*

## How to play

| Key | Action |
|---|---|
| **A** | Approve: weird, but human |
| **D** | Delete: spam, scams, phishing |
| **SPACE** | Quarantine: not a person |
| **Q** | Quarantine the oldest SIGNAL in the auto-mod stream |
| **F** / **R** | Slow-mo freeze / mass shredder |
| **1–9**, **Tab** | Buy upgrades, switch upgrade tabs |
| **Arrows** + **SPACE** | Purge servers during the boss |
| **Esc** / **M** | Pause / mute |

On touch devices, swipe right to approve, left to delete and up to quarantine.

Modes: **Night shift** (story) · **Daily shift #N** (same seed for everyone) · **Speedrun** (weekly seed) · **Endless**.

## Tech

| Layer | Stack |
|---|---|
| Game | Pure-TypeScript deterministic engine (fixed 60 Hz, seeded mulberry32, JSON state, act checkpoints). The balance is verified by a full-shift economy simulation in CI. |
| UI | React 19 + Vite 8, external store with selector subscriptions, direct DOM writes for hot numbers, WebGL2 background shader, Canvas2D particles and stream, Web Audio synthesized SFX and drone, PWA, a portal build for Poki / CrazyGames / itch |
| API | FastAPI · Redis (ZSET leaderboards, Lua token-bucket rate limiting, idempotency keys, HyperLogLog, presence) · Kafka with a circuit breaker and Redis Streams fallback · Postgres 17 (SQLAlchemy async + Alembic) written behind by a worker · HMAC run tokens + anti-cheat · Pillow share cards · WebSocket live counter |
| Ops | Docker Compose (Nginx edge with share-card cache, 2× API, worker, Kafka KRaft, Redis, Postgres, Prometheus, Grafana) · Kubernetes manifests (HPA, PDB, zone spread) · k6 launch-spike test · GitHub Actions CI |

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for diagrams, the capacity estimate and failure modes.

## Run it

```bash
# Frontend only (fully playable offline)
cd frontend && npm ci && npm run dev            # http://localhost:5173

# Full stack
docker compose up --build                       # http://localhost:8080 · Grafana :3000 · Prometheus :9090

# Backend dev
cd backend && uv sync && uv run uvicorn app.main:app --reload
```

| Task | Command |
|---|---|
| Frontend checks | `npm run lint && npm run typecheck && npm test` |
| Balance sim, verbose | `npm run sim` |
| Backend checks | `uv run ruff check app tests && uv run pytest` |
| Portal zip build | `npm run build:portal`, output in `frontend/dist-portal/` |
| Load test | `k6 run -e BASE=http://localhost:8080 infra/k6/launch-spike.js` |

## Docs

* [Game design](docs/GAME_DESIGN.md): acts, tells, upgrades, endings, modes, share loop
* [Research](docs/RESEARCH.md): genre analysis, competitors, the brief's claims checked against sources
* [Architecture](docs/ARCHITECTURE.md): system design, capacity, failure modes
* [Design system](docs/DESIGN_SYSTEM.md): tokens, type, components, motion. Figma: https://www.figma.com/design/xxkQeewSnQEZMnyLE65f0S

All posts, users, companies and products in the game are fictional.
