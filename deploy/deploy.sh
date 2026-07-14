#!/usr/bin/env bash
# Idempotent deploy for the self-hosted VPS option (backend + Caddy). The database
# is external (Supabase Postgres) — set DATABASE_URL in deploy/.env.production.
# For a fully-managed deploy, prefer Fly.io/Render (see deploy/SUPABASE_DEPLOY.md).
#   ./deploy/deploy.sh            # build + (re)start backend + caddy
#   ./deploy/deploy.sh --pull     # git pull first, then deploy
set -euo pipefail

cd "$(dirname "$0")/.."
COMPOSE="docker compose -f deploy/docker-compose.prod.yml"

for arg in "$@"; do
  case "$arg" in
    --pull)   echo "▶ git pull"; git pull --ff-only ;;
    *) echo "unknown arg: $arg"; exit 1 ;;
  esac
done

if [ ! -f deploy/.env.production ]; then
  echo "✘ deploy/.env.production is missing. Copy deploy/.env.production.example and fill it in."
  exit 1
fi

echo "▶ Validating compose config"
$COMPOSE config >/dev/null

echo "▶ Building + starting"
$COMPOSE up -d --build --remove-orphans

echo "▶ Waiting for backend health"
for _ in $(seq 1 30); do
  if $COMPOSE exec -T backend wget -qO- http://127.0.0.1:4000/health >/dev/null 2>&1; then
    echo "✅ backend healthy"; break
  fi
  sleep 2
done

echo "▶ Pruning dangling images"
docker image prune -f >/dev/null || true
echo "✅ deploy complete. Verify:  ./deploy/smoke.sh https://api.lokips.com/api/v1"
