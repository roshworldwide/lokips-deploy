#!/bin/bash
# Blank 71 additions for NavBarVerifyTour's test_b71_* checks, on top of
# seed_navbar_tour.sh. LOCAL backend and a throwaway database only — never
# production.
# - 60 more messages in navtester's chat with Priya (the chat that has to open
#   at its latest message), a few of them long.
# - A fourth account with a long username (test_b71_loggingOutOneAccount…).
# Usage: API=http://localhost:4002/api/v1 ios/tools/seed_b71_tour.sh
set -e
API=${API:-http://localhost:4000/api/v1}
PW='NavTest#2026x'
J='Content-Type: application/json'
json() { python3 -c "import json,sys;print(json.load(sys.stdin)$1)"; }
login() { curl -sf -X POST $API/auth/login -H "$J" -d "{\"identifier\":\"$1\",\"password\":\"$PW\"}" | json '["token"]'; }

TN=$(login navtester); TP=$(login priyasharma); TA=$(login arjunmehta)
NAV=$(curl -sf $API/auth/me -H "Authorization: Bearer $TN" | json '["user"]["id"]')
C=$(curl -sf -X POST $API/conversations -H "$J" -H "Authorization: Bearer $TP" -d "{\"targetUserId\":\"$NAV\"}" | json '["conversationId"]')
for i in $(seq -w 1 60); do
  if [ $((10#$i % 2)) -eq 0 ]; then T=$TN; else T=$TP; fi
  BODY="B71 message $i"
  if [ $((10#$i % 7)) -eq 0 ]; then
    BODY="B71 message $i: a longer one, so the chat has bubbles of every height - the kind of message that wraps over three or four lines on a phone and moves the bottom of the list."
  fi
  curl -sf -X POST $API/conversations/$C/messages -H "$J" -H "Authorization: Bearer $T" -d "{\"body\":\"$BODY\"}" >/dev/null
done

# A fourth account with a long username.
SIGN=$(curl -s -X POST $API/auth/signup -H "$J" -d "{\"name\":\"Chitra Nair\",\"username\":\"chitra_nair_official\",\"email\":\"chitra71@example.test\",\"password\":\"$PW\"}")
TC=$(curl -sf -X POST $API/auth/email-verify/confirm -H "$J" -d '{"email":"chitra71@example.test","code":"000000"}' | json '["token"]' 2>/dev/null || login chitra_nair_official)
curl -sf -X POST $API/auth/onboarding -H "$J" -H "Authorization: Bearer $TC" -d '{"interests":["technology"],"follow":[]}' >/dev/null || true
echo "seeded Blank 71 additions (chat $C)"
