#!/usr/bin/env bash
# THE SAFETY NET. Run before anything else and again right before cutover.
#
# Produces deploy/aws/backups/<timestamp>/
#   db.dump          pg_dump custom format (public schema, no owners/grants) — restorable anywhere
#   schema.sql       plain-text schema for eyeballing
#   rowcounts.txt    per-table row counts (used by 03_verify_db.sh)
#   media/           every object in the Supabase `media` bucket
#   MANIFEST.txt
# and, if the AWS backups bucket exists already, mirrors the folder there too.
#
# Nothing here writes to Supabase. Safe to run any number of times.
. "$(dirname "$0")/_lib.sh"
need pg_dump psql rclone
load_env
: "${SUPABASE_DB_URL:?set SUPABASE_DB_URL in $ENV_FILE (session-mode pooler, port 5432)}"

TS="$(date -u +%Y%m%dT%H%M%SZ)"
DIR="$BACKUP_ROOT/$TS"
mkdir -p "$DIR/media"
log "backup → $DIR"

log "row counts (source)"
row_counts "$SUPABASE_DB_URL" | tee "$DIR/rowcounts.txt" | awk '{n+=$2} END {print "  " NR " tables, " n " rows"}'

log "pg_dump (custom format, public schema)"
pg_dump "$SUPABASE_DB_URL" \
  --format=custom --schema=public --no-owner --no-privileges --no-comments \
  --file="$DIR/db.dump"
pg_dump "$SUPABASE_DB_URL" --schema-only --schema=public --no-owner --no-privileges > "$DIR/schema.sql"
ok "db.dump $(du -h "$DIR/db.dump" | cut -f1)"

log "verifying the dump is readable"
pg_restore --list "$DIR/db.dump" >/dev/null && ok "dump lists cleanly"

if [ -n "${SUPABASE_S3_ACCESS_KEY:-}" ]; then
  log "media bucket → local copy"
  rclone_supabase_env
  rclone copy "supa:$SUPABASE_BUCKET" "$DIR/media" --progress --transfers 16 --checkers 32 --stats-one-line
  rclone size "supa:$SUPABASE_BUCKET" | tee "$DIR/media-size.txt"
  ok "media copied"
else
  warn "SUPABASE_S3_ACCESS_KEY not set — skipping media backup (create S3 access keys in Supabase → Storage → Settings)"
fi

{
  echo "created_utc=$TS"
  echo "source=supabase:$SUPABASE_PROJECT_REF"
  echo "db_dump_sha256=$(shasum -a 256 "$DIR/db.dump" | cut -d' ' -f1)"
  echo "media_files=$(find "$DIR/media" -type f | wc -l | tr -d ' ')"
} > "$DIR/MANIFEST.txt"
cat "$DIR/MANIFEST.txt"

if BUCKET="$(tf_out backups_bucket 2>/dev/null)" && [ -n "$BUCKET" ]; then
  log "mirroring to s3://$BUCKET/$TS/"
  aws s3 sync "$DIR" "s3://$BUCKET/$TS/" --only-show-errors
  ok "off-site copy done"
else
  warn "AWS backups bucket not created yet — re-run after terraform apply to mirror off-site, or keep the local copy safe"
fi

ln -sfn "$TS" "$BACKUP_ROOT/latest"
ok "backup complete: $DIR   (latest → $TS)"
echo
echo "Restore anywhere with:  pg_restore --no-owner --no-privileges -d <url> $DIR/db.dump"
