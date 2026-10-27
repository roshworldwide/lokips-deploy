#!/usr/bin/env bash
# Read-only sanity checks on RDS after a restore: extensions, migration
# version, indexes, and the search paths the app relies on.
. "$(dirname "$0")/_lib.sh"

read -r -d '' REMOTE <<'SH' || true
psql "$TARGET_URL" -X -v ON_ERROR_STOP=1 <<'SQL'
\echo --- extensions
SELECT extname, extversion FROM pg_extension WHERE extname IN ('citext','pg_trgm');
\echo --- schema version (expect the same number the Fly app reports)
SELECT max(version) AS schema_version FROM schema_version;
\echo --- indexes
SELECT count(*) AS index_count FROM pg_indexes WHERE schemaname='public';
\echo --- trigram search works
SELECT name, similarity(name, 'chatgpt') AS s FROM tools ORDER BY s DESC LIMIT 3;
\echo --- citext works (case-insensitive email lookup)
SELECT count(*) FROM users WHERE email = upper(email)::citext LIMIT 1;
\echo --- size
SELECT pg_size_pretty(pg_database_size(current_database())) AS db_size;
\echo --- media urls still pointing at supabase (expected before Phase 3, 0 after)
SELECT count(*) FROM users WHERE avatar_url LIKE '%supabase.co%' OR banner_url LIKE '%supabase.co%';
SQL
SH
bash "$(dirname "$0")/run_in_vpc.sh" "$REMOTE"
