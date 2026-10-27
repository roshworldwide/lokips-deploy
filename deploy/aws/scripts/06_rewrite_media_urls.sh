#!/usr/bin/env bash
# Phase 3b: rewrite every stored media URL from the Supabase public base to
# the CloudFront base — in EVERY text/citext/varchar/json/jsonb column of every
# public table, discovered from information_schema so the fork's extra tables
# are covered too. Runs in ONE transaction and logs per-column counts into
# media_url_rewrites so it can be audited and reversed exactly.
#
#   bash 06_rewrite_media_urls.sh            forward  (supabase → cloudfront)
#   bash 06_rewrite_media_urls.sh --reverse  rollback (cloudfront → supabase)
#   bash 06_rewrite_media_urls.sh --dry-run  counts only, no changes
. "$(dirname "$0")/_lib.sh"
need aws

OLD="$SUPABASE_STORAGE_HOST/storage/v1/object/public/$SUPABASE_BUCKET/"
NEW="$(tf_out media_public_base_url)/"
MODE="apply"
for a in "$@"; do case "$a" in
  --reverse) T="$OLD"; OLD="$NEW"; NEW="$T";;
  --dry-run) MODE="dry";;
  *) die "unknown arg $a";;
esac; done

echo "  from: $OLD"
echo "  to:   $NEW"
[ "$MODE" = "dry" ] || confirm "Rewrite URLs in RDS (target only) as above? A backup of the target is taken first."

read -r -d '' REMOTE <<'SH' || true
set -e
if [ "$MODE" != "dry" ]; then
  echo "pre-rewrite safety dump of the target"
  pg_dump "$TARGET_URL" --format=custom --schema=public --no-owner --no-privileges --file=/tmp/pre-rewrite.dump
  ls -la /tmp/pre-rewrite.dump
  apk add --no-cache aws-cli >/dev/null 2>&1
  KEY="rds/pre-rewrite-$(date -u +%Y%m%dT%H%M%SZ).dump"
  aws s3 cp /tmp/pre-rewrite.dump "s3://$BACKUP_BUCKET/$KEY" --only-show-errors && echo "safety dump: s3://$BACKUP_BUCKET/$KEY"
fi
psql "$TARGET_URL" -X -v ON_ERROR_STOP=1 -v old="$OLD_BASE" -v new="$NEW_BASE" -v mode="$MODE" <<'SQL'
CREATE TABLE IF NOT EXISTS media_url_rewrites (
  id bigserial PRIMARY KEY, ran_at timestamptz NOT NULL DEFAULT now(),
  tbl text NOT NULL, col text NOT NULL, rows_changed bigint NOT NULL,
  old_base text NOT NULL, new_base text NOT NULL, dry_run boolean NOT NULL
);
BEGIN;
DO $$
DECLARE r record; n bigint; total bigint := 0; q text;
  v_old text := :'old'; v_new text := :'new'; v_dry boolean := (:'mode' = 'dry');
BEGIN
  FOR r IN
    SELECT table_name, column_name, data_type FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name <> 'media_url_rewrites'
      AND data_type IN ('text','character varying','citext','json','jsonb','USER-DEFINED')
      AND (data_type <> 'USER-DEFINED' OR udt_name = 'citext')
    ORDER BY table_name, column_name
  LOOP
    IF r.data_type IN ('json','jsonb') THEN
      q := format('UPDATE %I SET %I = replace(%I::text, %L, %L)::%s WHERE %I::text LIKE %L',
                  r.table_name, r.column_name, r.column_name, v_old, v_new, r.data_type, r.column_name, '%' || v_old || '%');
    ELSE
      q := format('UPDATE %I SET %I = replace(%I, %L, %L) WHERE %I LIKE %L',
                  r.table_name, r.column_name, r.column_name, v_old, v_new, r.column_name, '%' || v_old || '%');
    END IF;
    IF v_dry THEN
      EXECUTE format('SELECT count(*) FROM %I WHERE %I::text LIKE %L', r.table_name, r.column_name, '%' || v_old || '%') INTO n;
    ELSE
      EXECUTE q; GET DIAGNOSTICS n = ROW_COUNT;
    END IF;
    IF n > 0 THEN
      RAISE NOTICE '%.%: % rows', r.table_name, r.column_name, n;
      INSERT INTO media_url_rewrites (tbl, col, rows_changed, old_base, new_base, dry_run) VALUES (r.table_name, r.column_name, n, v_old, v_new, v_dry);
      total := total + n;
    END IF;
  END LOOP;
  RAISE NOTICE 'TOTAL rows: %', total;
END $$;
COMMIT;
\echo --- remaining references to the old base (expect 0 after a real run)
SELECT count(*) AS remaining FROM (
  SELECT 1 FROM users WHERE avatar_url LIKE '%' || :'old' || '%' OR banner_url LIKE '%' || :'old' || '%'
  UNION ALL SELECT 1 FROM posts WHERE media_url LIKE '%' || :'old' || '%' OR media_json LIKE '%' || :'old' || '%'
  UNION ALL SELECT 1 FROM tools WHERE image_url LIKE '%' || :'old' || '%'
) s;
SQL
echo "REWRITE_DONE"
SH
bash "$(dirname "$0")/run_in_vpc.sh" "$REMOTE" "OLD_BASE=$OLD" "NEW_BASE=$NEW" "MODE=$MODE"
