#!/usr/bin/env bash
# ROLLBACK GUIDE. Prints the exact reversal for whichever step went wrong and
# runs the automated parts. Nothing here is destructive on its own; every
# step asks before acting.
#
#   bash 11_rollback.sh dns        → point api.lokips.com back at Fly (manual DNS, this prints the record)
#   bash 11_rollback.sh image      → redeploy the previous container image on ECS
#   bash 11_rollback.sh storage    → switch uploads back to Supabase Storage + reverse the URL rewrite
#   bash 11_rollback.sh db         → dump RDS and restore it into Supabase (for writes made after cutover)
#   bash 11_rollback.sh all        → everything, in the right order
. "$(dirname "$0")/_lib.sh"
need aws terraform
STEP="${1:-}"

rb_dns() {
  echo
  warn "DNS rollback (manual — at your DNS provider):"
  echo "   api.lokips.com   CNAME   lokips-api.fly.dev     (TTL 60)"
  echo "   (remove/replace the CNAME/ALIAS that points at $(tf_out alb_dns_name))"
  echo "   Fly keeps serving as long as the app is not deleted: flyctl status --app $FLY_APP"
  echo "   Verify:  dig +short api.lokips.com ; curl -s https://api.lokips.com/health"
  echo "   Mobile apps need nothing — they follow DNS. Old resolvers may take up to the previous TTL to notice."
}

rb_image() {
  bash "$(dirname "$0")/08_deploy.sh" --rollback
}

rb_storage() {
  warn "This reverts new uploads to Supabase Storage and rewrites CloudFront URLs back to Supabase ones."
  echo "1) set STORAGE_BACKEND back to \"supabase\" in terraform/ecs.tf (local.container_env), then:"
  echo "     bash 08_deploy.sh \"\$(cat $AWS_DIR/.last_pushed_image)\""
  echo "2) copy objects uploaded to S3 since the switch back to Supabase (nothing is deleted):"
  echo "     rclone copy aws:$(tf_out media_bucket) supa:$SUPABASE_BUCKET --s3-no-check-bucket"
  echo "3) reverse the URL rewrite:"
  confirm "Run the reverse URL rewrite on RDS now?"
  bash "$(dirname "$0")/06_rewrite_media_urls.sh" --reverse
}

rb_db() {
  load_env
  : "${SUPABASE_DB_URL:?}"
  warn "This restores the CURRENT RDS data into Supabase, replacing what Supabase has (Supabase's own backups remain in its dashboard)."
  echo "   Only needed if users wrote to AWS after cutover and you are going back to Fly+Supabase."
  bash "$(dirname "$0")/10_backup_rds.sh" --download
  DUMP="$(ls -t "$BACKUP_ROOT"/rds-*/db.dump | head -1)"
  confirm "Restore $DUMP into Supabase (public schema is dropped and recreated there)?"
  psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public; CREATE EXTENSION IF NOT EXISTS citext; CREATE EXTENSION IF NOT EXISTS pg_trgm;"
  pg_restore --no-owner --no-privileges --exit-on-error -j 4 -d "$SUPABASE_DB_URL" "$DUMP"
  ok "Supabase now holds the RDS data as of $(basename "$(dirname "$DUMP")")"
}

case "$STEP" in
  dns) rb_dns;;
  image) rb_image;;
  storage) rb_storage;;
  db) rb_db;;
  all)
    rb_dns
    confirm "DNS pointed back at Fly? (traffic must be off AWS before the data steps)"
    rb_storage
    rb_db
    ;;
  *) sed -n '2,12p' "$0"; exit 1;;
esac
