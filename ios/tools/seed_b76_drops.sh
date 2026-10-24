#!/bin/bash
# Drops for LokipsiOSUITests/B77DropsHandoffTour, through the real /drops API, on top
# of seed_navbar_tour.sh (navtester follows Priya and Arjun). LOCAL backend and
# a throwaway database only — never production. MEDIA must hold photo1.jpg,
# photo2.jpg (JPEG) and clip1.mp4.
# - Priya: two photo drops and a 4-second video drop; she starts "Diwali Party"
#   (Delhi) and "Startup Meetup" (Bengaluru, left empty).
# - Arjun: a photo drop, and one dropped into Diwali Party.
# - navtester: a drop of their own, which Priya has seen, liked and replied to.
# Usage: MEDIA=/path/to/media ios/tools/seed_b76_drops.sh
set -e
API=${API:-http://localhost:4000/api/v1}
MEDIA=${MEDIA:?set MEDIA to the folder with photo1.jpg, photo2.jpg and clip1.mp4}
PW='NavTest#2026x'
J='Content-Type: application/json'
json() { python3 -c "import json,sys;print(json.load(sys.stdin)$1)"; }
login() { curl -sf -X POST $API/auth/login -H "$J" -d "{\"identifier\":\"$1\",\"password\":\"$PW\"}" | json '["token"]'; }
me() { curl -sf $API/auth/me -H "Authorization: Bearer $1" | json '["user"]["id"]'; }
# drop token file [eventId] [duration] -> first drop id (fields go before the file)
drop() {
  local args=()
  [ -n "$3" ] && args+=(-F "eventId=$3")
  [ -n "$4" ] && args+=(-F "duration=$4")
  curl -sf -X POST $API/drops -H "Authorization: Bearer $1" "${args[@]}" -F "file=@$2" | json '["drops"][0]["id"]'
}
event() { # token name location hours cover -> id
  curl -sf -X POST $API/drops/events -H "Authorization: Bearer $1" \
    -F "name=$2" -F "location=$3" -F "hours=$4" -F "cover=@$5" | json '["event"]["id"]'
}

T1=$(login navtester)
T2=$(login priyasharma)
T3=$(login arjunmehta)
U1=$(me $T1)

drop $T2 $MEDIA/photo1.jpg >/dev/null
drop $T2 $MEDIA/photo2.jpg >/dev/null
drop $T2 $MEDIA/clip1.mp4 "" 4 >/dev/null
drop $T3 $MEDIA/photo2.jpg >/dev/null
E1=$(event $T2 "Diwali Party" "Delhi" 24 $MEDIA/photo1.jpg)
event $T2 "Startup Meetup" "Bengaluru" 12 $MEDIA/photo2.jpg >/dev/null
drop $T3 $MEDIA/photo1.jpg "$E1" >/dev/null

MINE=$(drop $T1 $MEDIA/photo1.jpg)
curl -sf -X POST $API/drops/seen -H "$J" -H "Authorization: Bearer $T2" -d "{\"ring\":\"$U1\"}" >/dev/null
curl -sf -X POST $API/drops/$MINE/like -H "$J" -H "Authorization: Bearer $T2" -d '{"liked":true}' >/dev/null
curl -sf -X POST $API/drops/$MINE/replies -H "$J" -H "Authorization: Bearer $T2" -d '{"text":"Nice one, Nav!"}' >/dev/null
echo "seeded b76 drops: event $E1, navtester's drop $MINE"
