#!/bin/sh
# Container entrypoint: optional migrations, then one uvicorn process bound to the platform's $PORT.
set -e
if [ "${QZ_MIGRATE_ON_START:-false}" = "true" ]; then
  alembic upgrade head
fi
exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}" \
  --proxy-headers --forwarded-allow-ips='*' --no-server-header --timeout-keep-alive 30
