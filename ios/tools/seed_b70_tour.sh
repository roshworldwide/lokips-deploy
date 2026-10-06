#!/bin/bash
# Blank 70 additions on top of seed_navbar_tour.sh, for NavBarVerifyTour's
# Blank 70 tests. LOCAL backend and a throwaway database only — never production.
# Two text posts from Priya either side of the 260-character "Show more" limit,
# and a few catalogue tools whose logos look like production's (Google favicon
# service: a solid tile, a dark tile, a white square, a rounded tile).
# Usage: DB=lokips_navtest ios/tools/seed_navbar_tour.sh && DB=lokips_navtest ios/tools/seed_b70_tour.sh
set -e
API=${API:-http://localhost:4000/api/v1}
DB=${DB:-lokips_navtest}
PW='NavTest#2026x'
J='Content-Type: application/json'
json() { python3 -c "import json,sys;print(json.load(sys.stdin)$1)"; }
T2=$(curl -sf -X POST $API/auth/login -H "$J" -d "{\"identifier\":\"priyasharma\",\"password\":\"$PW\"}" | json '["token"]')

post() { curl -sf -X POST $API/posts -H "$J" -H "Authorization: Bearer $T2" -d "{\"content\":\"$1\"}" >/dev/null; }
# 300 characters: the first 260 show, then "Show more". The tail word is past 260.
LONG=$(python3 -c "
head = 'B70 long post: '
body = head + ('words that keep going across the card ' * 10)
body = body[:259] + 'X' + ' and this TAILEND sits past the limit, only after Show more.'
print(body[:300])")
post "$LONG"
# 250 characters: under the limit, shown whole, no "Show more" (it had one at 140).
MID=$(python3 -c "
head = 'B70 medium post: '
print((head + ('a sentence that fits on the card ' * 10))[:245] + ' DONE')")
post "$MID"

psql -U postgres -h localhost "$DB" -q <<'SQL'
INSERT INTO tools (id, owner_id, name, slug, tagline, description, category, image_url, website_url, price_inr, is_published, created_at, updated_at)
SELECT v.id, 'usr_lokips_official', v.name, v.slug, v.tagline, v.tagline, 'Developer Tools',
       'https://www.google.com/s2/favicons?domain=' || v.domain || '&sz=256', 'https://' || v.domain, 0, 1,
       (extract(epoch from now()) * 1000)::bigint, (extract(epoch from now()) * 1000)::bigint
FROM (VALUES
  ('tool_b70_incident', 'incident.io', 'incident-io-b70', 'Incident response on Slack.', 'incident.io'),
  ('tool_b70_snyk', 'Snyk', 'snyk-b70', 'Find and fix vulnerabilities.', 'snyk.io'),
  ('tool_b70_semgrep', 'Semgrep', 'semgrep-b70', 'Static analysis at scale.', 'semgrep.dev'),
  ('tool_b70_rosebud', 'Rosebud Journal', 'rosebud-b70', 'An AI journal that listens.', 'rosebud.app')
) AS v(id, name, slug, tagline, domain)
ON CONFLICT (slug) DO NOTHING;
SQL
echo "seeded Blank 70 additions into $DB"
