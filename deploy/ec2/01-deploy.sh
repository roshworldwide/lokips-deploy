#!/usr/bin/env bash
# Clone/pull + build + (re)start the backend. Safe to re-run for every deploy.
# Usage: bash 01-deploy.sh [--pull]
#   first run:  bash 01-deploy.sh            (clones if REPO_DIR doesn't exist yet)
#   redeploys:  bash 01-deploy.sh --pull      (git pull, rebuild, restart)
set -euo pipefail

REPO_URL="${REPO_URL:-git@github.com:<org>/<repo>.git}"
REPO_DIR="${REPO_DIR:-$HOME/lokips}"
COMPOSE="docker compose -f $REPO_DIR/deploy/ec2/docker-compose.prod.yml --env-file $REPO_DIR/deploy/ec2/.env.production"

echo "▶ Phase 4: clone/pull"
if [ ! -d "$REPO_DIR/.git" ]; then
  git clone "$REPO_URL" "$REPO_DIR"
elif [ "${1:-}" = "--pull" ]; then
  git -C "$REPO_DIR" pull --ff-only
fi

echo "▶ Phase 5: environment check"
if [ ! -f "$REPO_DIR/deploy/ec2/.env.production" ]; then
  echo "✘ deploy/ec2/.env.production is missing. Copy .env.production.example, fill in secrets, and re-run."
  exit 1
fi

echo "▶ Phase 6: validate compose config"
$COMPOSE config >/dev/null

echo "▶ Phase 7: build + start"
$COMPOSE up -d --build --remove-orphans

echo "▶ Phase 8: wait for backend health"
for _ in $(seq 1 30); do
  if $COMPOSE exec -T backend wget -qO- http://127.0.0.1:4000/health >/dev/null 2>&1; then
    echo "✅ backend healthy"
    break
  fi
  sleep 2
done

echo "▶ Pruning dangling images"
docker image prune -f >/dev/null || true

echo "✅ Deploy complete. Verify from outside:  bash $REPO_DIR/deploy/ec2/smoke.sh https://api.lokips.com/api/v1"
