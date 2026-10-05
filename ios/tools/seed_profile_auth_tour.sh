#!/bin/bash
# Seeds a LOCAL backend (NODE_ENV=development, a throwaway database — never
# production) for LokipsiOSUITests/ProfileAuthTour, on top of
# seed_navbar_tour.sh (which makes navtester / priyasharma / arjunmehta):
#   @meeraprivate — a private account navtester doesn't follow ("Requested")
#   @kavyaphoto   — a public account with a profile photo (the avatar viewer),
#                   the PNG uploaded to the backend's own /uploads
# Safe to re-run: an account that exists is signed in to instead.
# Usage: API=http://localhost:4102/api/v1 ios/tools/seed_profile_auth_tour.sh
set -e
API=${API:-http://localhost:4000/api/v1}
ORIGIN=${API%/api/v1}
PW='NavTest#2026x'
J='Content-Type: application/json'
json() { python3 -c "import json,sys;print(json.load(sys.stdin)$1)"; }
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

account() { # name username email → prints a token
  if curl -sf -X POST $API/auth/signup -H "$J" \
      -d "{\"name\":\"$1\",\"username\":\"$2\",\"email\":\"$3\",\"password\":\"$PW\"}" >/dev/null; then
    curl -sf -X POST $API/auth/email-verify/confirm -H "$J" -d "{\"email\":\"$3\",\"code\":\"000000\"}" | json '["token"]'
  else
    curl -sf -X POST $API/auth/login -H "$J" -d "{\"identifier\":\"$2\",\"password\":\"$PW\"}" | json '["token"]'
  fi
}
onboard() {
  curl -sf -X POST $API/auth/onboarding -H "$J" -H "Authorization: Bearer $1" \
    -d '{"interests":["technology","startups"],"follow":[]}' >/dev/null
}
patch_me() { curl -sf -X PATCH $API/users/me -H "$J" -H "Authorization: Bearer $1" -d "$2" >/dev/null; }

TM=$(account "Meera Private" meeraprivate meera@example.test)
onboard "$TM"
patch_me "$TM" '{"name":"Meera Private","isPrivate":true}'

TK=$(account "Kavya Photo" kavyaphoto kavya@example.test)
onboard "$TK"
# A 512x512 two-tone PNG, written without any imaging library.
python3 - "$TMP/avatar.png" <<'EOF'
import struct, sys, zlib
w = h = 512
rows = b''.join(
    b'\x00' + b''.join(
        bytes((40 + x // 4, 101, 179)) if (x - 256) ** 2 + (y - 200) ** 2 < 120 ** 2 or y > 360
        else bytes((250, 214, 120)) for x in range(w))
    for y in range(h))
def chunk(kind, data):
    return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) \
    + chunk(b'IDAT', zlib.compress(rows, 9)) + chunk(b'IEND', b'')
open(sys.argv[1], 'wb').write(png)
EOF
UP=$(curl -sf -X POST $API/uploads -H "Authorization: Bearer $TK" -F "file=@$TMP/avatar.png;type=image/png" | json '["url"]')
case "$UP" in http*) AVATAR=$UP ;; *) AVATAR=$ORIGIN$UP ;; esac
patch_me "$TK" "{\"avatar\":\"$AVATAR\"}"
curl -sf -X POST $API/posts -H "$J" -H "Authorization: Bearer $TK" \
  -d '{"content":"Kavya here, testing how a profile photo opens up"}' >/dev/null || true
echo "seeded @meeraprivate (private) and @kavyaphoto (avatar $AVATAR)"
