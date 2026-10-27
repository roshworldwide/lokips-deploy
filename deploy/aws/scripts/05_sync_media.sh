#!/usr/bin/env bash
# Phase 3a: copy every object from Supabase Storage `media` to the S3 media
# bucket. COPY, never sync-with-delete: nothing is removed on either side.
# Re-runnable; only new/changed objects are transferred on later runs (run it
# once early, then again during the cutover freeze to catch the tail).
. "$(dirname "$0")/_lib.sh"
need rclone aws
load_env
: "${SUPABASE_S3_ACCESS_KEY:?}" "${SUPABASE_S3_SECRET_KEY:?}"

DEST="$(tf_out media_bucket)"
rclone_supabase_env; rclone_aws_env

log "source size"; rclone size "supa:$SUPABASE_BUCKET"
log "copy supa:$SUPABASE_BUCKET → aws:$DEST"
rclone copy "supa:$SUPABASE_BUCKET" "aws:$DEST" \
  --progress --transfers 16 --checkers 32 --stats-one-line \
  --s3-no-check-bucket --metadata
log "verify (size + count on both sides; 'check' compares hashes/sizes per object)"
rclone size "aws:$DEST"
rclone check "supa:$SUPABASE_BUCKET" "aws:$DEST" --one-way --size-only && ok "every source object exists in S3 with the same size"

log "spot-check one object through CloudFront"
BASE="$(tf_out media_public_base_url)"
FIRST="$(rclone lsf "aws:$DEST" --files-only | head -1)"
[ -n "$FIRST" ] && curl -sI "$BASE/$FIRST" | head -1
