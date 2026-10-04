#!/bin/bash
# Seeds a LOCAL backend (http://localhost:4000, NODE_ENV=development, a throwaway
# database — never production) for LokipsiOSUITests/FeedOneFeedTests: a viewer
# (feedtester, password below) who follows two of four authors, 32 text posts
# (more than one 20-post feed) and four video posts from different accounts
# using a generated 20-second clip with a frame counter (needs ffmpeg).
# Usage: DB=lokips_feedtour ios/tools/seed_feed_tour.sh
set -e
API=${API:-http://localhost:4000/api/v1} # another local backend: API=http://localhost:4100/api/v1
DB=${DB:-lokips_feedtour}
PW='FeedTest#2026x'
J='Content-Type: application/json'
json() { python3 -c "import json,sys;print(json.load(sys.stdin)$1)"; }

# The search route filters on tools.status, which production got from the audit
# bundle but schema.pg.sql doesn't create yet.
psql -U postgres -h localhost "$DB" -qc "ALTER TABLE tools ADD COLUMN IF NOT EXISTS status text"

signup() { # name username email
  curl -sf -X POST $API/auth/signup -H "$J" -d "{\"name\":\"$1\",\"username\":\"$2\",\"email\":\"$3\",\"password\":\"$PW\"}" >/dev/null
  curl -sf -X POST $API/auth/email-verify/confirm -H "$J" -d "{\"email\":\"$3\",\"code\":\"000000\"}"
}
token() { echo "$1" | json '["token"]'; }
uid() { echo "$1" | json '["user"]["id"]'; }
R0=$(signup "Feed Tester" feedtester feedtester@example.test)
R1=$(signup "Alice Rao" alicerao alice@example.test)
R2=$(signup "Bala Iyer" balaiyer bala@example.test)
R3=$(signup "Chitra Nair" chitranair chitra@example.test)
R4=$(signup "Dev Kapoor" devkapoor dev@example.test)
T0=$(token "$R0"); T1=$(token "$R1"); T2=$(token "$R2"); T3=$(token "$R3"); T4=$(token "$R4")
U1=$(uid "$R1"); U2=$(uid "$R2")

for T in $T0 $T1 $T2 $T3 $T4; do
  curl -sf -X POST $API/auth/onboarding -H "$J" -H "Authorization: Bearer $T" -d '{"interests":["technology","startups","cricket"],"follow":[]}' >/dev/null
done
curl -sf -X POST $API/follows/$U1 -H "Authorization: Bearer $T0" >/dev/null
curl -sf -X POST $API/follows/$U2 -H "Authorization: Bearer $T0" >/dev/null

post() { curl -sf -X POST $API/posts -H "$J" -H "Authorization: Bearer $1" -d "$2" >/dev/null; }
TOKENS=($T1 $T2 $T3 $T4)
TAGS=("#cricket" "#startups" "#monsoon" "#design")
for i in $(seq 1 32); do
  T=${TOKENS[$(( i % 4 ))]}
  post "$T" "{\"content\":\"B64 post #$i: a short update for the one-feed harness ${TAGS[$(( i % 4 ))]}\"}"
done

CLIP=$(mktemp -d)/b64-clip.mp4
ffmpeg -hide_banner -loglevel error -y -f lavfi -i testsrc=duration=20:size=360x640:rate=24 \
  -c:v libx264 -pix_fmt yuv420p -movflags +faststart "$CLIP"
for i in 1 2 3 4; do
  T=${TOKENS[$(( i - 1 ))]}
  URL=$(curl -sf -X POST $API/uploads -H "Authorization: Bearer $T" -F "file=@$CLIP;type=video/mp4" | json '["url"]')
  case "$URL" in /*) URL="${API%/api/v1}$URL" ;; esac # local disk storage answers with a path
  post "$T" "{\"content\":\"B64 video $i\",\"media\":[\"$URL\"],\"mediaType\":\"video\"}"
done
echo "seeded $DB"
