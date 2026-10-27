#!/usr/bin/env bash
# Shared helpers. Source this; do not run it.
set -euo pipefail

AWS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO_DIR="$(cd "$AWS_DIR/../.." && pwd)"
TF_DIR="$AWS_DIR/terraform"
ENV_FILE="$AWS_DIR/.env.migration"
BACKUP_ROOT="$AWS_DIR/backups"

SUPABASE_PROJECT_REF="zgiqrsxalklnhgcydcup"
SUPABASE_STORAGE_HOST="https://${SUPABASE_PROJECT_REF}.supabase.co"
SUPABASE_S3_ENDPOINT="https://${SUPABASE_PROJECT_REF}.storage.supabase.co/storage/v1/s3"
SUPABASE_BUCKET="media"

FLY_APP="lokips-api"

log()  { printf '\033[1;34m▶ %s\033[0m\n' "$*"; }
ok()   { printf '\033[1;32m✓ %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m! %s\033[0m\n' "$*"; }
die()  { printf '\033[1;31m✘ %s\033[0m\n' "$*" >&2; exit 1; }

need() { for t in "$@"; do command -v "$t" >/dev/null 2>&1 || die "missing tool: $t"; done; }

# Loads deploy/aws/.env.migration (gitignored) without echoing anything.
load_env() {
  [ -f "$ENV_FILE" ] || die "missing $ENV_FILE — copy .env.migration.example and fill it in"
  set -a; . "$ENV_FILE"; set +a
}

tf_out() { terraform -chdir="$TF_DIR" output -raw "$1"; }

aws_region() { terraform -chdir="$TF_DIR" output -raw region 2>/dev/null || echo "${AWS_REGION:-ap-south-1}"; }

confirm() {
  local msg="$1"
  printf '\n%s\nType YES to continue: ' "$msg"
  read -r ans
  [ "$ans" = "YES" ] || die "aborted"
}

# Supabase Storage exposes an S3-compatible endpoint. rclone reads its config
# from env vars so no config file with keys is ever written to disk.
rclone_supabase_env() {
  export RCLONE_CONFIG_SUPA_TYPE=s3
  export RCLONE_CONFIG_SUPA_PROVIDER=Other
  export RCLONE_CONFIG_SUPA_ACCESS_KEY_ID="$SUPABASE_S3_ACCESS_KEY"
  export RCLONE_CONFIG_SUPA_SECRET_ACCESS_KEY="$SUPABASE_S3_SECRET_KEY"
  export RCLONE_CONFIG_SUPA_ENDPOINT="$SUPABASE_S3_ENDPOINT"
  export RCLONE_CONFIG_SUPA_REGION="ap-south-1"
  export RCLONE_CONFIG_SUPA_FORCE_PATH_STYLE=true
}

rclone_aws_env() {
  export RCLONE_CONFIG_AWS_TYPE=s3
  export RCLONE_CONFIG_AWS_PROVIDER=AWS
  export RCLONE_CONFIG_AWS_ENV_AUTH=true
  export RCLONE_CONFIG_AWS_REGION="$(aws_region)"
}

# Row counts for every table in public — used to prove source == target.
read -r -d '' ROWCOUNT_SQL <<'SQL' || true
SELECT c.relname AS tbl,
       (xpath('/row/cnt/text()', query_to_xml(format('select count(*) as cnt from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text::bigint AS rows
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind = 'r' AND n.nspname = 'public'
ORDER BY 1;
SQL

row_counts() { # $1 = connection url
  psql "$1" -X -At -F ' ' -v ON_ERROR_STOP=1 -c "$ROWCOUNT_SQL"
}
