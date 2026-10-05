#!/bin/bash
# Seeds the Opinions data for LokipsiOSUITests/OpinionsServerTour on a LOCAL
# backend (NODE_ENV=development, a throwaway database — never production).
# Run tools/seed_navbar_tour.sh first (it creates navtester, priyasharma and
# arjunmehta); this adds three more voters (meerakapoor, kabirsingh, diyarao,
# same password) and replaces ALL Opinions rows with: five L.Topics (one,
# L.Diwali2026, created by navtester), opinions by several users (three by
# navtester: one each in L.Delhiprotest2026, L.GenZvoice and L.Diwali2026)
# and votes that give L.Delhiprotest2026 a fixed order:
#   priya's 4▲ 0▼ · arjun's 3▲ 1▼ · navtester's 2▲ 0▼ · meera's 0▲ 1▼
# plus a sixth, L.Longthread (the oldest, so last on home): 95 opinions — four
# pages of 30 — by the other five accounts, no votes and no views, so the
# thread is newest first ("Long thread #95" on top, "#1" at the bottom). The
# tour's paging test scrolls it.
# Re-runnable: it wipes the Opinions tables first, so run it before each tour
# (the tour votes, saves, posts and deletes).
# Usage: API=http://localhost:4103/api/v1 DB=lokips_b67_opinions ios/tools/seed_opinions_tour.sh
set -e
API=${API:-http://localhost:4000/api/v1}
DB=${DB:-lokips_navtest}
PW='NavTest#2026x'
J='Content-Type: application/json'
json() { python3 -c "import json,sys;print(json.load(sys.stdin)$1)"; }

psql -U postgres -h localhost "$DB" -qc \
  "TRUNCATE ltopics, opinions, opinion_votes, opinion_saves, ltopic_saves, opinion_view_log, opinion_reports CASCADE"

# A token for the user, signing them up (dev OTP 000000) the first time.
token() { # username name email
  local r
  r=$(curl -s -X POST $API/auth/login -H "$J" -d "{\"identifier\":\"$1\",\"password\":\"$PW\"}")
  if ! echo "$r" | grep -q '"token"'; then
    curl -sf -X POST $API/auth/signup -H "$J" -d "{\"name\":\"$2\",\"username\":\"$1\",\"email\":\"$3\",\"password\":\"$PW\"}" >/dev/null
    r=$(curl -sf -X POST $API/auth/email-verify/confirm -H "$J" -d "{\"email\":\"$3\",\"code\":\"000000\"}")
    curl -sf -X POST $API/auth/onboarding -H "$J" -H "Authorization: Bearer $(echo "$r" | json '["token"]')" \
      -d '{"interests":["technology","cricket"],"follow":[]}' >/dev/null
  fi
  echo "$r" | json '["token"]'
}
NAV=$(token navtester "Nav Tester" navtester@example.test)
PRI=$(token priyasharma "Priya Sharma" priya@example.test)
ARJ=$(token arjunmehta "Arjun Mehta" arjun@example.test)
MEE=$(token meerakapoor "Meera Kapoor" meera@example.test)
KAB=$(token kabirsingh "Kabir Singh" kabir@example.test)
DIY=$(token diyarao "Diya Rao" diya@example.test)

topic() { # token slug description → id (created a beat apart, so home's newest-first order is fixed)
  sleep 0.05
  curl -sf -X POST $API/opinions/topics -H "$J" -H "Authorization: Bearer $1" \
    -d "{\"slug\":\"$2\",\"description\":\"$3\"}" | json '["topic"]["id"]'
}
opinion() { # token topic text → id
  sleep 0.02
  curl -sf -X POST $API/opinions/topics/$2/opinions -H "$J" -H "Authorization: Bearer $1" \
    -d "{\"text\":\"$3\"}" | json '["opinion"]["id"]'
}
vote() { # token opinion up|down
  curl -sf -X POST $API/opinions/$2/vote -H "$J" -H "Authorization: Bearer $1" -d "{\"dir\":\"$3\"}" >/dev/null
}

# First, so it's the oldest topic (last on home).
LONG=$(topic $KAB Longthread "Ninety-five opinions to scroll through. The thread loads the next page as you reach the end.")
VOICES=($PRI $ARJ $MEE $KAB $DIY)
for i in $(seq 1 95); do
  opinion ${VOICES[$((i % 5))]} $LONG "Long thread #$i: one of ninety-five, here so the thread has pages to load." >/dev/null
done

DELHI=$(topic $PRI Delhiprotest2026 "Farmer protests near Jantar Mantar this week. What do you think about how the government is handling it? Share your take.")
GENZ=$(topic $ARJ GenZvoice "What do people over 30 not understand about our generation? Speak freely, no judgment.")
DIWALI=$(topic $NAV Diwali2026 "Diwali plans, family drama, sweet recipes, or fireworks debate - whatever is on your mind this festival season.")
WFH=$(topic $PRI WorkFromHome "Is WFH still a thing in your company? Are they forcing you back? How is the fight going?")
CRICKET=$(topic $ARJ CricketvsFootball "Cricket or football - which one actually owns the weekend, and why is this argument never finished?")

D1=$(opinion $PRI $DELHI "The way this is being covered makes the protest look like a traffic problem. It is about prices and broken promises.")
D2=$(opinion $ARJ $DELHI "I walked past yesterday. Most people were sitting quietly. The loud part is only what reaches the cameras.")
D3=$(opinion $NAV $DELHI "If the government wants this to end, it has to answer the price question in public, not in a closed meeting.")
D4=$(opinion $MEE $DELHI "Both sides are talking past each other. Somebody has to sit down with the numbers.")
G1=$(opinion $ARJ $GENZ "You tell us to move out and be independent, then act shocked that rent is the whole salary.")
G2=$(opinion $NAV $GENZ "We are not lazy. We are refusing to call unpaid overtime a personality.")
W1=$(opinion $KAB $DIWALI "Mom's kaju katli recipe just hits different. No shop can match it.")
W2=$(opinion $NAV $DIWALI "The best part of Diwali is the four days before when nobody expects productivity.")
F1=$(opinion $DIY $WFH "My company just quietly stopped renewing coworking passes. Nobody said come back but the pressure is real.")
C1=$(opinion $MEE $CRICKET "A Sunday without a cricket broadcast still feels like the wifi is down.")

for T in $ARJ $MEE $KAB $DIY; do vote $T $D1 up; done
for T in $PRI $MEE $KAB; do vote $T $D2 up; done
vote $DIY $D2 down
for T in $PRI $ARJ; do vote $T $D3 up; done
vote $KAB $D4 down
for T in $PRI $MEE $KAB; do vote $T $G1 up; done
vote $PRI $G2 up
for T in $PRI $ARJ; do vote $T $W1 up; done
vote $MEE $F1 up
vote $ARJ $C1 up

# A few views from the other accounts, so the eye counts aren't all zero.
for T in $PRI $ARJ $MEE $KAB $DIY; do
  curl -sf -X POST $API/opinions/views -H "$J" -H "Authorization: Bearer $T" \
    -d "{\"topicIds\":[\"$DELHI\",\"$GENZ\",\"$DIWALI\",\"$WFH\",\"$CRICKET\"],\"opinionIds\":[\"$D1\",\"$D2\",\"$D3\",\"$D4\"]}" >/dev/null
done
echo "seeded opinions in $DB"
