#!/usr/bin/env bash
# Read-only production stats. Run from backend/:  bash scripts/prod_user_count.sh
# Reads DATABASE_URL from .env.prod; never prints it.
# Bot house accounts (users.is_bot, src/bots) are left out of every user,
# signup, session and post count (spec R3) and reported on their own row. A
# database that predates the bot schema has no is_bot column: everyone counts.
set -euo pipefail
cd "$(dirname "$0")/.."
URL=$(sed -n 's/^DATABASE_URL=//p' .env.prod | tr -d '"'"'"'')
[ -n "$URL" ] || { echo "DATABASE_URL not found in backend/.env.prod" >&2; exit 1; }
NOW_MS=$(( $(date +%s) * 1000 ))
psql "$URL" -X -v ON_ERROR_STOP=1 -v now_ms="$NOW_MS" <<'SQL'
SELECT EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = current_schema() AND table_name = 'users' AND column_name = 'is_bot') AS has_is_bot \gset
\if :has_is_bot
  \set human 'COALESCE(u.is_bot, 0) = 0'
  \set bot 'u.is_bot = 1'
\else
  \set human 'true'
  \set bot 'false'
\endif
SELECT 'total_users'          AS metric, count(*) AS value FROM users u WHERE :human
UNION ALL SELECT 'signed_up_last_7d',   count(*) FROM users u WHERE :human AND u.created_at > :now_ms - 7*86400000::bigint
UNION ALL SELECT 'signed_up_last_30d',  count(*) FROM users u WHERE :human AND u.created_at > :now_ms - 30*86400000::bigint
UNION ALL SELECT 'active_sessions',     count(*) FROM sessions s JOIN users u ON u.id = s.user_id WHERE :human
UNION ALL SELECT 'devices_with_push',   count(*) FROM devices
UNION ALL SELECT 'posts',               count(*) FROM posts p JOIN users u ON u.id = p.user_id WHERE :human
UNION ALL SELECT 'messages',            count(*) FROM messages
UNION ALL SELECT 'tools',               count(*) FROM tools
UNION ALL SELECT 'bot_accounts',        count(*) FROM users u WHERE :bot
UNION ALL SELECT 'schema_version',      max(version) FROM schema_version
UNION ALL SELECT 'db_size_mb',          pg_database_size(current_database())/1024/1024;
SQL
