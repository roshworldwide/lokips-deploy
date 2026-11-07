#!/bin/bash
# Seeds a LOCAL backend (http://localhost:4000, NODE_ENV=development, a throwaway
# database — never production) for LokipsiOSUITests/ReferLiveTour:
#   gocha  with four friends who joined with his code, opened the app and follow him
#   diaverma with a published tool, liked by ten people, each on their own phone
# Usage: DB=lokips_refer_live ios/tools/seed_refer_tour.sh
set -e
API=${API:-http://localhost:4000/api/v1}
DB=${DB:-lokips_refer_live}
PW='ReferLive#2026x'
J='Content-Type: application/json'
json() { python3.11 -c "import json,sys;print(json.load(sys.stdin)$1)"; }
sql() { psql -U postgres -h localhost "$DB" -qAtc "$1"; }

# name username [inviteCode] -> the confirm response
account() {
  local body="{\"name\":\"$1\",\"username\":\"$2\",\"email\":\"$2@example.test\",\"password\":\"$PW\",\"type\":\"individual\",\"interests\":[]"
  [ -n "$3" ] && body="$body,\"inviteCode\":\"$3\""
  curl -sf -X POST "$API/auth/signup" -H "$J" -d "$body}" >/dev/null
  curl -sf -X POST "$API/auth/email-verify/confirm" -H "$J" -d "{\"email\":\"$2@example.test\",\"code\":\"000000\"}"
}
# token: finishes onboarding, then opens the app on a phone of its own (phone-name)
settle() {
  curl -sf -X POST "$API/auth/onboarding" -H "$J" -H "Authorization: Bearer $1" -d '{"interests":["technology","startups","cricket"],"follow":[]}' >/dev/null
  curl -sf -X POST "$API/refer/device" -H "$J" -H "Authorization: Bearer $1" -d "{\"platform\":\"ios\",\"iosDeviceHash\":\"seed-$2\"}" >/dev/null
}

R=$(account "Gocha Sharma" gocha); T=$(echo "$R" | json '["token"]'); U=$(echo "$R" | json '["user"]["id"]')
settle "$T" gocha
CODE=$(curl -sf "$API/refer/joining" -H "Authorization: Bearer $T" | json '["inviteCode"]')
i=0
for pair in "Aisha Khan:aisha" "Rohan Iyer:rohan" "Meher Kulkarni:meher" "Kabir Das:kabir"; do
  R=$(account "${pair%%:*}" "${pair##*:}" "$CODE"); F=$(echo "$R" | json '["token"]')
  settle "$F" "${pair##*:}"
  curl -sf -X POST "$API/follows/$U" -H "Authorization: Bearer $F" >/dev/null
  # Hours apart, so the claim isn't held for looking arranged.
  i=$((i+1)); sql "UPDATE users SET created_at = created_at - $i * 18000000 WHERE username = '${pair##*:}'"
done

R=$(account "Dia Verma" diaverma); T=$(echo "$R" | json '["token"]'); U=$(echo "$R" | json '["user"]["id"]')
settle "$T" diaverma
NOW=$(python3.11 -c 'import time;print(int(time.time()*1000))')
sql "INSERT INTO tools (id, owner_id, name, slug, is_published, created_at, updated_at) VALUES ('tool_desk_agent', '$U', 'Desk Agent', 'desk-agent', 1, $NOW, $NOW)"
for n in 1 2 3 4 5 6 7 8 9 10; do
  R=$(account "Liker $n" "liker$n"); L=$(echo "$R" | json '["token"]')
  settle "$L" "liker$n"
  curl -sf -X POST "$API/tools/tool_desk_agent/like" -H "Authorization: Bearer $L" >/dev/null
  sql "UPDATE tool_likes SET created_at = created_at - $n * 3600000 WHERE user_id = '$(echo "$R" | json '["user"]["id"]')'"
done
echo "seeded: gocha (code $CODE), diaverma. Password: $PW"
