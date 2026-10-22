#!/bin/bash
# Video posts for LokipsiOSUITests/B75VideoTour: the production Clips stream's
# real files (2026-10-20), streamed through a phone-network stand-in
# (tools/mobile_proxy.py: the API's 302 hop, then the bytes
# from production S3 under one shared bandwidth budget), plus one post whose
# video sits on the deleted Supabase project, as old posts' do. Run after
# seed_navbar_tour.sh against the throwaway local database — never production.
# Usage: PROXY=http://127.0.0.1:8898/api/v1/media ios/tools/seed_b75_videos.sh
set -e
API=${API:-http://localhost:4000/api/v1}
PROXY=${PROXY:-http://127.0.0.1:8898/api/v1/media}
PW='NavTest#2026x'
J='Content-Type: application/json'
json() { python3 -c "import json,sys;print(json.load(sys.stdin)$1)"; }
login() { curl -sf -X POST $API/auth/login -H "$J" -d "{\"identifier\":\"$1\",\"password\":\"$PW\"}" | json '["token"]'; }
post() { # token content media-url -> id
  curl -sf -X POST $API/posts -H "$J" -H "Authorization: Bearer $1" \
    -d "{\"content\":\"$2\",\"media\":[\"$3\"],\"mediaType\":\"video\"}" | json '["post"]["id"]'
}
T1=$(login navtester)
T2=$(login priyasharma)
T3=$(login arjunmehta)

# The dead one first (oldest): its file was on the Supabase project that's gone.
DEAD=$(post $T1 "Old clip from before the storage move" \
  "https://zgiqrsxalklnhgcydcup.supabase.co/storage/v1/object/public/media/msyzznm4_89679fd716f7.mp4")

KEYS="media/mutgxhik_f0b52a2b5756.mp4 media/mumxmlqu_c5ee0adc22ec.mp4 media/mvg9i7io_1bd96400799f.mp4
media/muffjfme_f5dfbf6f8752.mp4 media/muxvu5xy_a52eacfea0ff.mp4 media/muzb14da_fa6ac6bd0899.mp4
media/mujp6tl0_24453677fed0.mp4 mu30ma2y_b3b8f695c8f8.mp4 media/mutgz3an_d8b24568b024.mp4
media/mumsnaq8_d10cdcfe68b9.mp4 media/mvg9zw21_403fc9128792.mp4 mu30k3cb_be4f4a8cf750.mp4
media/muxvxdpv_054a94a3151e.mp4 media/muwn7v5x_e5657a5e0e86.mp4 media/mv7vlnqv_9c5831e517c0.mp4
mu30lgr3_c7ce38f2ab9d.mp4 media/mvg9b5pj_27cfb3ee97e5.mp4"
i=0
for k in $KEYS; do
  i=$((i+1))
  if [ $((i % 2)) -eq 0 ]; then T=$T2; else T=$T3; fi
  post $T "Real clip $i from production" "$PROXY/$k" >/dev/null
done
echo "seeded b75: 17 production clips via $PROXY, dead clip $DEAD"
