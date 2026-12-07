#!/bin/sh
# Container entrypoint: optional sidecar Redis and migrations, then one uvicorn process bound to $PORT.
set -e
if [ "${QZ_EMBEDDED_REDIS:-false}" = "true" ]; then
  # Single-container hosts without a managed Redis: ephemeral, loopback-only, memory-capped.
  redis-server --bind 127.0.0.1 --port 6379 --dir /tmp --save '' --appendonly no \
    --maxmemory "${QZ_EMBEDDED_REDIS_MAXMEMORY:-96mb}" --maxmemory-policy volatile-lru --daemonize yes
  export QZ_REDIS_URL="redis://127.0.0.1:6379/0"
fi
if [ "${QZ_MIGRATE_ON_START:-false}" = "true" ]; then
  alembic upgrade head
fi
exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}" \
  --proxy-headers --forwarded-allow-ips='*' --no-server-header --timeout-keep-alive 30
