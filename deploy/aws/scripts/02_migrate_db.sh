#!/usr/bin/env bash
# Phase 2: restore the latest Supabase dump into RDS, then compare row counts.
#
# Idempotent and non-destructive on the SOURCE. On the TARGET it drops and
# recreates the public schema first, so it can be re-run any number of times
# (e.g. once for rehearsal, once more during the cutover freeze).
#
#   bash 02_migrate_db.sh [backup-dir]     default: backups/latest
. "$(dirname "$0")/_lib.sh"
need aws pg_restore

DIR="${1:-$BACKUP_ROOT/latest}"
[ -f "$DIR/db.dump" ] || die "no db.dump in $DIR — run 01_backup_supabase.sh first"
BUCKET="$(tf_out backups_bucket)"
REGION="$(aws_region)"
TS="$(basename "$(cd "$DIR" && pwd -P)")"
KEY="$TS/db.dump"

log "uploading dump to s3://$BUCKET/$KEY"
aws s3 cp "$DIR/db.dump" "s3://$BUCKET/$KEY" --only-show-errors
URL="$(aws s3 presign --region "$REGION" "s3://$BUCKET/$KEY" --expires-in 3600)"

confirm "This will DROP and recreate schema public on the RDS instance (target only; Supabase untouched) and restore $DIR/db.dump."

read -r -d '' REMOTE <<'SH' || true
set -e
echo "downloading dump"
wget -q -O /tmp/db.dump "$DUMP_URL"
ls -la /tmp/db.dump
echo "preparing target"
psql "$TARGET_URL" -v ON_ERROR_STOP=1 <<'SQL'
DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
SQL
echo "restoring (4 parallel jobs)"
pg_restore --no-owner --no-privileges --exit-on-error -j 4 -d "$TARGET_URL" /tmp/db.dump
echo "analyzing"
psql "$TARGET_URL" -c "ANALYZE;"
echo "row counts (target):"
psql "$TARGET_URL" -X -At -F ' ' -c "
SELECT c.relname, (xpath('/row/cnt/text()', query_to_xml(format('select count(*) as cnt from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text::bigint
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind = 'r' AND n.nspname = 'public' ORDER BY 1;"
echo "RESTORE_DONE"
SH

bash "$(dirname "$0")/run_in_vpc.sh" "$REMOTE" "DUMP_URL=$URL" | tee "$DIR/restore.log"
grep -q RESTORE_DONE "$DIR/restore.log" || die "restore did not complete"

log "comparing row counts source vs target"
sed -n '/row counts (target):/,/RESTORE_DONE/p' "$DIR/restore.log" | sed '1d;$d' | sed 's/^ *//' | sort > "$DIR/rowcounts.target.txt"
sort "$DIR/rowcounts.txt" > "$DIR/rowcounts.source.sorted.txt"
if diff "$DIR/rowcounts.source.sorted.txt" "$DIR/rowcounts.target.txt" > "$DIR/rowcounts.diff" ; then
  ok "row counts identical for every table"
else
  warn "row counts differ (source < target = writes since the dump; anything else needs a look):"
  cat "$DIR/rowcounts.diff"
fi
