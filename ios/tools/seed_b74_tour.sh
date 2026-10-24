#!/bin/bash
# Adds media posts with replies to the LOCAL navbar-tour backend for the
# Blank 74 UI tests (the reply composer opened from a reply row and from the
# feed, and its preview of the replied-to media). Run after
# seed_navbar_tour.sh, against the same throwaway database — never production.
# MEDIA_BASE must serve photo1.jpg, photo2.jpg and clip1.mp4 with Range
# support (`python3 tools/serve_clips.py <dir> 8765`).
# Usage: MEDIA_BASE=http://localhost:8765 ios/tools/seed_b74_tour.sh
set -e
API=${API:-http://localhost:4000/api/v1}
MEDIA_BASE=${MEDIA_BASE:-http://localhost:8765}
PW='NavTest#2026x'
J='Content-Type: application/json'
json() { python3 -c "import json,sys;print(json.load(sys.stdin)$1)"; }
login() { curl -sf -X POST $API/auth/login -H "$J" -d "{\"identifier\":\"$1\",\"password\":\"$PW\"}" | json '["token"]'; }
post() { # token body-json -> post id
  curl -sf -X POST $API/posts -H "$J" -H "Authorization: Bearer $1" -d "$2" | json '["post"]["id"]'
}
reply() { # token post-id content [parent-reply-id] -> reply id
  local parent=""
  [ -n "$4" ] && parent=",\"parentReplyId\":\"$4\""
  curl -sf -X POST $API/posts/$2/replies -H "$J" -H "Authorization: Bearer $1" \
    -d "{\"content\":\"$3\"$parent}" | json '["reply"]["id"]'
}

T1=$(login navtester)
T2=$(login priyasharma)
T3=$(login arjunmehta)

# Views on navtester's own photo and video posts, for the Revenue page check
# (6 + 12 = 18 seeded views; the feed adds its own as the tests scroll).
impressions() { # post-id count token
  for i in $(seq 1 $2); do curl -sf -X POST $API/posts/$1/impression -H "Authorization: Bearer $3" >/dev/null; done
}
P4=$(post $T1 "{\"content\":\"Nav Tester photo for the revenue check\",\"media\":[\"$MEDIA_BASE/photo2.jpg\"],\"mediaType\":\"image\"}")
P5=$(post $T1 "{\"content\":\"Nav Tester clip for the revenue check\",\"media\":[\"$MEDIA_BASE/clip2.mp4\"],\"mediaType\":\"video\"}")
impressions $P4 3 $T2; impressions $P4 3 $T3
impressions $P5 6 $T2; impressions $P5 6 $T3

P6=$(post $T3 "{\"content\":\"Long video post from Arjun: a longer caption that runs over several lines, so that with the clip under it the reply field starts out below the keyboard and the composer has to bring it into sight #cricket\",\"media\":[\"$MEDIA_BASE/clip3.mp4\"],\"mediaType\":\"video\"}")
P3=$(post $T2 "{\"content\":\"Two photos from Priya, swipe for the second #startups\",\"media\":[\"$MEDIA_BASE/photo1.jpg\",\"$MEDIA_BASE/photo2.jpg\"],\"mediaType\":\"image\"}")
P2=$(post $T3 "{\"content\":\"Video post from Arjun: nets session clip #cricket\",\"media\":[\"$MEDIA_BASE/clip1.mp4\"],\"mediaType\":\"video\"}")
reply $T2 $P2 "Great timing on that cover drive" >/dev/null
reply $T1 $P2 "Which ground is this?" >/dev/null
P1=$(post $T2 "{\"content\":\"Photo post from Priya: the new office whiteboard #startups\",\"media\":[\"$MEDIA_BASE/photo1.jpg\"],\"mediaType\":\"image\"}")
R1=$(reply $T3 $P1 "Arjun replying: love the whiteboard, what is the plan for Q4?")
reply $T1 $P1 "Nav Tester here, this looks great" >/dev/null
reply $T2 $P1 "Priya answering Arjun: shipping the reply composer fix first" $R1 >/dev/null
reply $T3 $P1 "A second comment from Arjun so the list scrolls a little further down the screen" >/dev/null
echo "seeded b74: photo $P1 video $P2 two-photo $P3"
