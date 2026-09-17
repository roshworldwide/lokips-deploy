#!/usr/bin/env bash
# One-command production run of the Web Network tool-database overhaul.
# Everything README.md's "Run order (production)" lists, in order, stopping
# at the first error:
#
#   0. backup            -> tools_backup_before_audit (one-shot; a second run
#                           fails on purpose because the backup would be stale)
#   1-10. SQL            -> schema columns, junk delete, publisher fix,
#                           category splits, deprecations (idempotent)
#   dry run              -> prints what the CSV/JSON will do; nothing written
#   apply                -> URL check, 811 updates, 193 inserts (~15 min)
#   11. verify           -> the Section 11 numbers, with what to expect
#
# Usage, from anywhere:
#   bash backend/scripts/audit/run_production.sh          # asks before applying
#   bash backend/scripts/audit/run_production.sh --yes    # no prompt
#
# DATABASE_URL is read from backend/.env.prod unless already exported. It is
# never echoed. Rehearsed end to end on 2026-09-17 against a copy of
# production rebuilt from the backup table — see README.md for the numbers.
set -euo pipefail
cd "$(dirname "$0")"
BACKEND="$(cd ../.. && pwd)"

if [ -z "${DATABASE_URL:-}" ]; then
  [ -f "$BACKEND/.env.prod" ] || { echo "DATABASE_URL is not set and $BACKEND/.env.prod is missing" >&2; exit 1; }
  set -a; . "$BACKEND/.env.prod"; set +a
fi
PY="$BACKEND/.venv/bin/python"
if [ ! -x "$PY" ]; then
  echo "Python venv missing. Create it once:" >&2
  echo "  cd $BACKEND && python3 -m venv .venv && .venv/bin/pip install 'psycopg[binary]' requests" >&2
  exit 1
fi

SQL=01_lokips_migration.sql
# Pull a section range out of the migration by its headers, so this does not
# depend on line numbers.
section() { awk -v from="$1" -v to="$2" '
  index($0, "SECTION " from " ") { on = 1 }
  index($0, "SECTION " to " ")   { on = 0 }
  on' "$SQL"; }

step() { printf '\n\033[1m== %s ==\033[0m\n' "$*"; }

step "0. Backup"
section 0 1 | psql "$DATABASE_URL" -X -q -v ON_ERROR_STOP=1

step "1-10. Schema additions, junk delete, publisher fix, category splits, deprecations"
section 1 11 | psql "$DATABASE_URL" -X -q -v ON_ERROR_STOP=1

step "Dry run (nothing written)"
"$PY" 02_apply_audit.py --dry-run --skip-url-check

if [ "${1:-}" != "--yes" ]; then
  printf '\nExpected above: 811 tier tags, 75 category reassignments, 38 verify flags, 194 loaded, 1 duplicate skipped.\n'
  read -r -p "Apply to production now? [y/N] " answer
  [ "$answer" = "y" ] || [ "$answer" = "Y" ] || { echo "Stopped before applying. Backup and schema changes are in place; rerun to apply."; exit 0; }
fi

step "Apply (URL check, 811 updates, 193 inserts — about 15 minutes)"
"$PY" 02_apply_audit.py

step "11. Verify"
psql "$DATABASE_URL" -X -A -t -v ON_ERROR_STOP=1 <<'EOSQL'
SELECT 'total tools           ' || count(*) || '   (expect 1013 = 824 - 4 junk + 193 new)' FROM tools;
SELECT 'tier ' || rpad(coalesce(tier,'NULL'), 13) || ' ' || count(*) || CASE tier
         WHEN 'consumer' THEN '   (expect 412)' WHEN 'professional' THEN '   (expect 257)'
         WHEN 'enterprise' THEN '   (expect 335)' ELSE '   (expect 9 — user-published tools stay untagged)' END
  FROM tools GROUP BY tier ORDER BY tier NULLS LAST;
SELECT 'status ' || rpad(status, 11) || ' ' || count(*) || CASE status
         WHEN 'live' THEN '   (expect 959)' WHEN 'unverified' THEN '   (expect 46)'
         WHEN 'deprecated' THEN '   (expect 8)' ELSE '' END
  FROM tools GROUP BY status ORDER BY status;
SELECT 'Customer Support (Chatbots) left  ' || count(*) || '   (expect 0)' FROM tools WHERE category = 'Customer Support (Chatbots)';
SELECT 'Automation Workflows left         ' || count(*) || '   (expect 0)' FROM tools WHERE category = 'Automation Workflows';
SELECT 'junk rows left                    ' || count(*) || '   (expect 0)' FROM tools
  WHERE id IN ('tol_mrq66m7p_af55a99af999','tol_mrq6bje3_c20f9f8d44c5','tol_mrq6fav8_91911da5a65f','tol_mrq6h66m_8338735dd859','tol_msd46t7x_15af765476b9');
SELECT 'unpublished / null owner / null slug  ' || count(*) FILTER (WHERE is_published <> 1) || ' / '
       || count(*) FILTER (WHERE owner_id IS NULL) || ' / ' || count(*) FILTER (WHERE coalesce(slug,'') = '') || '   (expect 0 / 0 / 0)' FROM tools;
SELECT 'new tools reachable: ' || count(*) || '/6' FROM tools WHERE lower(name) IN ('qwen chat','ollama','lm studio','digilocker','manus','vyapar');
EOSQL

printf '\nDone. Rollback, only if something above is wrong:\n'
printf '  BEGIN; DELETE FROM tools; INSERT INTO tools SELECT * FROM tools_backup_before_audit; COMMIT;\n'
