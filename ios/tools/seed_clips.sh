#!/bin/bash
# Adds 40 short video posts ("clips") to the LOCAL navbar-tour backend for the
# Blank 65 UI tests (Search → Clips grid, the search results' Clips tab). Run
# after seed_navbar_tour.sh, against the same throwaway database — never
# production. CLIP_BASE must serve clip1.mp4 … clip40.mp4 (any short videos;
# serve them with `python3 tools/serve_clips.py <dir> 8765` — NOT `python3 -m
# http.server`, which ignores Range requests, so AVFoundation can't read them). 40, so that after
# the feed and the player have shown a few, more than a grid's worth (21) are
# still unplayed.
# Usage: CLIP_BASE=http://localhost:8765 ios/tools/seed_clips.sh
set -e
API=${API:-http://localhost:4000/api/v1} # another local backend: API=http://localhost:4100/api/v1
CLIP_BASE=${CLIP_BASE:-http://localhost:8765}
PW='NavTest#2026x'
J='Content-Type: application/json'
json() { python3 -c "import json,sys;print(json.load(sys.stdin)$1)"; }
login() { curl -sf -X POST $API/auth/login -H "$J" -d "{\"identifier\":\"$1\",\"password\":\"$PW\"}" | json '["token"]'; }

T2=$(login priyasharma)
T3=$(login arjunmehta)
for i in $(seq 1 40); do
  if [ $((i % 2)) -eq 0 ]; then T=$T2; else T=$T3; fi
  if [ $((i % 3)) -eq 0 ]; then
    CAP="Clip $i: sunset walk on the #beach"
  else
    CAP="Clip $i: nets session before the match #cricket"
  fi
  curl -sf -X POST $API/posts -H "$J" -H "Authorization: Bearer $T" \
    -d "{\"content\":\"$CAP\",\"media\":[\"$CLIP_BASE/clip$i.mp4\"],\"mediaType\":\"video\"}" >/dev/null
done
echo "seeded 40 clips"
