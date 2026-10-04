#!/bin/bash
# Seeds a LOCAL backend (http://localhost:4000, NODE_ENV=development, a throwaway
# database — never production) for LokipsiOSUITests/NavBarVerifyTour: three
# users (navtester / priyasharma / arjunmehta, password below) who follow each
# other, ~20 posts so the feed scrolls past the lower nav bar, a club so search
# has a club hit the app must NOT show, and one unread DM for navtester.
# Usage: DB=lokips_navtest ios/tools/seed_navbar_tour.sh
set -e
API=${API:-http://localhost:4000/api/v1} # another local backend: API=http://localhost:4100/api/v1
DB=${DB:-lokips_navtest}
PW='NavTest#2026x'
J='Content-Type: application/json'
json() { python3 -c "import json,sys;print(json.load(sys.stdin)$1)"; }

# The search route filters on tools.status, which production got from the audit
# bundle but schema.pg.sql doesn't create yet.
psql -U postgres -h localhost "$DB" -qc "ALTER TABLE tools ADD COLUMN IF NOT EXISTS status text"

signup() { # name username email
  curl -sf -X POST $API/auth/signup -H "$J" -d "{\"name\":\"$1\",\"username\":\"$2\",\"email\":\"$3\",\"password\":\"$PW\"}" >/dev/null
  curl -sf -X POST $API/auth/email-verify/confirm -H "$J" -d "{\"email\":\"$3\",\"code\":\"000000\"}"
}
R1=$(signup "Nav Tester" navtester navtester@example.test)
R2=$(signup "Priya Sharma" priyasharma priya@example.test)
R3=$(signup "Arjun Mehta" arjunmehta arjun@example.test)
T1=$(echo "$R1" | json '["token"]'); T2=$(echo "$R2" | json '["token"]'); T3=$(echo "$R3" | json '["token"]')
U1=$(echo "$R1" | json '["user"]["id"]'); U2=$(echo "$R2" | json '["user"]["id"]'); U3=$(echo "$R3" | json '["user"]["id"]')

for T in $T1 $T2 $T3; do
  curl -sf -X POST $API/auth/onboarding -H "$J" -H "Authorization: Bearer $T" -d '{"interests":["technology","startups","cricket"],"follow":[]}' >/dev/null
done
follow() { curl -sf -X POST $API/follows/$2 -H "Authorization: Bearer $1" >/dev/null; }
follow $T1 $U2; follow $T1 $U3; follow $T2 $U1; follow $T3 $U1; follow $T2 $U3; follow $T3 $U2

post() { curl -sf -X POST $API/posts -H "$J" -H "Authorization: Bearer $1" -d "{\"content\":\"$2\"}" >/dev/null; }
post $T2 "Navbar check: first post from Priya about building in public #startups"
post $T3 "Arjun here - the monsoon cricket season is on, who is watching today? #cricket"
post $T1 "Hello from Nav Tester, my very first post on Lokips"
for i in 1 2 3 4 5 6; do
  post $T3 "Arjun filler post $i: checking how the feed scrolls under the new bottom bar on a small phone screen. #product"
  post $T2 "Priya filler post $i: short update number $i from the navbar harness #startups"
done
post $T2 "Latest from Priya: this is the newest post at the top of the feed #news"

curl -sf -X POST $API/clubs -H "$J" -H "Authorization: Bearer $T2" -d '{"name":"Navbar Club","description":"Navbar test club"}' >/dev/null

C=$(curl -sf -X POST $API/conversations -H "$J" -H "Authorization: Bearer $T2" -d "{\"targetUserId\":\"$U1\"}" | json '["conversationId"]')
curl -sf -X POST $API/conversations/$C/messages -H "$J" -H "Authorization: Bearer $T2" -d '{"body":"Hey Nav Tester, did the new bottom bar land?"}' >/dev/null
echo "seeded $DB"
