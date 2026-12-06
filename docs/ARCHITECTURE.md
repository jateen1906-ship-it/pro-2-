# Architecture

## Principles

1. **The game never waits for the network.** The whole simulation runs client-side and deterministically. The backend only issues tickets and receives reports, and everything also works offline and on portals.
2. **The hot path touches only Redis.** Postgres is the system of record, written behind by a worker. Kafka decouples ingestion from persistence.
3. **Degrade, don't fail.**
   * Kafka down → Redis Streams fallback.
   * Postgres down → tickets and leaderboards keep working.
   * Redis down → rate limiting fails open, and the game stays playable offline.

## System diagram

```mermaid
flowchart LR
  subgraph Client["Browser / portal iframe"]
    UI["React 19 UI\n(selectors over external store)"]
    ENG["Deterministic engine\nfixed 60 Hz, seeded RNG"]
    FX["WebGL2 bg · Canvas2D particles\n· Web Audio synth"]
    SW["Service worker\n(precache + bg cache)"]
  end
  CDN["CDN / Nginx edge\nstatic, gzip, rate-limit,\nshare-card cache"]
  subgraph API["FastAPI × N (stateless, HPA)"]
    R1["/runs · /finish\nHMAC tokens · anti-cheat\nidempotency"]
    R2["/leaderboard · /stats/live\n/telemetry · WS /live"]
    R3["/share/:id.png · /s/:id"]
  end
  REDIS[("Redis\nZSET boards · Lua token bucket\nidempotency · HLL · presence\nshare cache · fallback streams")]
  KAFKA[["Kafka (KRaft)\nqz.runs · qz.telemetry\n6 partitions"]]
  WORKER["Worker × M\nconsumer group\nidempotent upserts"]
  PG[("Postgres 17\nplayers · runs · telemetry_daily")]
  PROM["Prometheus → Grafana"]

  UI <--> ENG
  ENG --> FX
  Client -->|HTTPS / WSS| CDN --> API
  API --> REDIS
  API -->|circuit breaker| KAFKA
  API -.->|breaker open| REDIS
  KAFKA --> WORKER
  REDIS -.->|XREADGROUP| WORKER
  WORKER --> PG
  API -.-> PG
  PROM -->|scrape /metrics| API
```

## Request flows

### Start a run
`POST /api/v1/runs`

1. Token bucket check (Lua, one round trip).
2. Pick the seed:
   * daily: `FNV-1a("daily:N")`, identical to the client;
   * speedrun: weekly seed;
   * otherwise random.
3. Issue a stateless HMAC token: `issued.HMAC(run|seed|mode|player|issued)`.
4. Store the ticket in a Redis hash with a 12 h TTL, `PFADD` the daily-unique HyperLogLog, and update the presence ZSET.
5. Publish `run.started` → Kafka.

If the API is unreachable, the client generates the same daily seed locally and the run is simply unranked.

### Finish a run
`POST /api/v1/runs/{id}/finish` with an `Idempotency-Key` header.

1. `SET idem:<key> pending NX`. A concurrent duplicate gets 409; a retry gets the stored response.
2. Load the ticket (Redis, falling back to Postgres), check that the player matches, and verify the HMAC.
3. **Anti-cheat**:
   * simulated seconds ≤ server wall-clock since issue + slack;
   * a clear can't be faster than the economy allows;
   * decisions/s ≤ the engine's input gate;
   * accuracy matches mistakes ÷ decisions;
   * splits are monotonic.

   Hard flags keep the run off the leaderboard but still let it be shared.
4. Leaderboard: a Lua "keep best score" `ZADD`, then `ZRANK`/`ZCARD` → rank and percentile.
5. Store the share report (30 d TTL), increment the global moderated counter, and publish `run.finished`.

### Share cards
`GET /api/v1/share/:id.png` renders with Pillow in a thread pool. The PNG is cached in Redis for 24 h, then by Nginx `proxy_cache` for 7 d (lock on, so a cache miss renders only once). After that it is served from the CDN as immutable.

### Live counter
Each API instance runs **one** broadcaster loop that reads Redis every 2 s and fans out to its own sockets. Redis load is O(instances), not O(players). The client reconnects with exponential backoff and jitter, and falls back to REST polling.

## Capacity estimate

Assumptions for a launch spike (a streamer posts the link):

| Quantity | Estimate |
|---|---|
| Concurrent players | 50,000 |
| Run starts | ~1 per player per 30 min → **~30 req/s** |
| Run finishes | **~30 req/s** |
| Title + report reads (live, leaderboard) | ~3 per session → **~100 req/s** |
| Telemetry | One batch per 15 s per player → **~3,300 req/s**. This is the dominant load: tiny payloads, a Kafka append and nothing else. |
| WebSockets (title screen) | ~10% of players → 5,000 sockets |

Throughput:

* **API**: one uvicorn process does roughly 2–4k simple req/s on 1 vCPU (orjson, uvloop, httptools). 3–5 pods with HPA headroom to 40.
* **Redis**: about 5 ops per finish, 2 per start and 3 per read → well under 10k ops/s, far below a single node's ~100k ops/s.
* **Kafka**: 6 partitions × small messages. Trivial at this scale; partitions cap worker parallelism at 6.
* **Postgres**: about 60 writes/s, batched by the worker. Leaderboards never query Postgres.

Storage: a run row is about 1 KB → 1M runs/day ≈ 1 GB/day. Partition `runs` by month once it exceeds ~50M rows.

## Failure modes

| Failure | Effect | Mitigation |
|---|---|---|
| Kafka unavailable | None visible | The circuit breaker opens after 5 failures (half-open probe after 15 s). Events go to `qz:fallback:*` Redis Streams, capped at 200k; the worker drains them with consumer groups and XACK. |
| Postgres unavailable | Tickets, boards and shares keep working | Write-behind: the worker retries and handlers are idempotent upserts. `/readyz` doesn't depend on Postgres. |
| Redis unavailable | Ranked play pauses | Rate limiting fails open. The client is offline-capable and stores runs locally. Use Redis with a replica + Sentinel / managed failover. |
| API pod crash | One request lost | The client's finish retry is idempotent. Nginx `proxy_next_upstream`; PDB `minAvailable: 2`. |
| Duplicate submissions | None | Idempotency key + "keep best" Lua script. |
| Cheated reports | Kept off the board | HMAC ticket, wall-clock bound, economy floor and input-rate bound. The fixed-seed engine makes server-side replay verification a natural next step. |
| Thundering herd on top-10 | — | 1 s in-process micro-cache plus `Cache-Control: max-age=5`. |
| Card render storm | — | Redis cache + Nginx cache with lock. Pillow runs off the event loop. |

## Frontend performance

* The engine mutates plain JSON state at a fixed 60 Hz (max 15 catch-up steps). React is notified at ~30 Hz, and components subscribe through `useSyncExternalStoreWithSelector`, so they only re-render when their slice changes.
* The big counter and funds are written **straight to the DOM** from the frame loop, with zero React renders.
* Particles use structure-of-arrays typed buffers with no GC churn, batched by colour.
* The WebGL2 background runs at 0.6× resolution and ~30 fps, with cross-fades between three AVIF/WebP plates (36–110 KB each).
* Code splitting: the end screens are lazy and warmed on idle.
* The PWA precaches the shell and latin font subsets; backgrounds are cache-first.
* Bundle: ~118 KB gzipped JS, 12 KB CSS.

## Local ops

```bash
docker compose up --build        # web on :8080, Grafana :3000, Prometheus :9090
k6 run -e BASE=http://localhost:8080 infra/k6/launch-spike.js
```

Kubernetes manifests in `infra/k8s/` include zone spread, an HPA, a PDB, a read-only root filesystem, non-root users and a pre-sync migration Job.
