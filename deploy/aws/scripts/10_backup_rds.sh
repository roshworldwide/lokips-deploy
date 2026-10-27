#!/usr/bin/env bash
# Dump the RDS database to the backups bucket (and optionally download it).
# Used: before any risky step on RDS, and for the post-cutover rollback path
# (RDS → Supabase) if writes have already landed on AWS.
#
#   bash 10_backup_rds.sh [--download]
. "$(dirname "$0")/_lib.sh"
need aws
BUCKET="$(tf_out backups_bucket)"
TS="$(date -u +%Y%m%dT%H%M%SZ)"
KEY="rds/$TS/db.dump"

read -r -d '' REMOTE <<'SH' || true
set -e
pg_dump "$TARGET_URL" --format=custom --schema=public --no-owner --no-privileges --file=/tmp/db.dump
ls -la /tmp/db.dump
apk add --no-cache aws-cli >/dev/null 2>&1
aws s3 cp /tmp/db.dump "s3://$BACKUP_BUCKET/$KEY" --only-show-errors
echo "uploaded s3://$BACKUP_BUCKET/$KEY"
psql "$TARGET_URL" -X -At -F ' ' -c "
SELECT c.relname, (xpath('/row/cnt/text()', query_to_xml(format('select count(*) as cnt from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text::bigint
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind = 'r' AND n.nspname = 'public' ORDER BY 1;"
echo "BACKUP_DONE"
SH
bash "$(dirname "$0")/run_in_vpc.sh" "$REMOTE" "KEY=$KEY"

if [ "${1:-}" = "--download" ]; then
  DIR="$BACKUP_ROOT/rds-$TS"; mkdir -p "$DIR"
  aws s3 cp "s3://$BUCKET/$KEY" "$DIR/db.dump" --only-show-errors
  ok "downloaded to $DIR/db.dump"
fi
echo "Also available: RDS automated backups + PITR (14 days) in the console → RDS → Snapshots."
