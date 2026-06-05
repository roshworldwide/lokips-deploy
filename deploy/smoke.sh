#!/usr/bin/env bash
# Lokips end-to-end smoke test. Runnable against any base URL:
#   ./deploy/smoke.sh                         # defaults to http://localhost:4000/api/v1
#   ./deploy/smoke.sh https://api.lokips.com/api/v1
#
# Flow: signup → post → feed → like → reply → logout → confirm revoked token fails.
# Requires: curl, jq.
set -euo pipefail

BASE="${1:-http://localhost:4000/api/v1}"
echo "▶ Smoke testing: $BASE"

command -v jq >/dev/null || { echo "✘ jq is required"; exit 1; }

pass=0; fail=0
check() { if [ "$1" = "$2" ]; then echo "  ✓ $3"; pass=$((pass+1)); else echo "  ✗ FAIL: $3 (expected $2, got $1)"; fail=$((fail+1)); fi; }

SUFFIX="$(date +%s)$RANDOM"
EMAIL="smoke_${SUFFIX}@example.com"
USERNAME="smk${SUFFIX:(-9)}"

# 1. signup
SIGNUP=$(curl -fsS -X POST "$BASE/auth/signup" -H 'Content-Type: application/json' \
  -d "{\"name\":\"Smoke\",\"username\":\"$USERNAME\",\"email\":\"$EMAIL\",\"password\":\"password123\",\"interests\":[]}")
TOKEN=$(echo "$SIGNUP" | jq -r '.token')
[ -n "$TOKEN" ] && [ "$TOKEN" != "null" ] && echo "  ✓ signup returned a token" && pass=$((pass+1)) || { echo "  ✗ signup failed"; fail=$((fail+1)); exit 1; }
AUTH="Authorization: Bearer $TOKEN"

# 2. create post
POST_ID=$(curl -fsS -X POST "$BASE/posts" -H "$AUTH" -H 'Content-Type: application/json' \
  -d '{"content":"smoke #ci post"}' | jq -r '.post.id')
check "$([ -n "$POST_ID" ] && echo ok || echo no)" "ok" "post created ($POST_ID)"

# 3. feed includes it
IN_FEED=$(curl -fsS "$BASE/feed" -H "$AUTH" | jq --arg id "$POST_ID" '[.posts[]?|select(.id==$id)]|length')
check "$IN_FEED" "1" "post appears in feed"

# 4. like → count 1
curl -fsS -X POST "$BASE/posts/$POST_ID/like" -H "$AUTH" >/dev/null
LIKES=$(curl -fsS "$BASE/posts/$POST_ID" -H "$AUTH" | jq '.post.likes')
check "$LIKES" "1" "like increments count"

# 5. reply
REPLY_CODE=$(curl -fsS -o /dev/null -w '%{http_code}' -X POST "$BASE/posts/$POST_ID/replies" -H "$AUTH" -H 'Content-Type: application/json' -d '{"content":"nice"}')
check "$REPLY_CODE" "201" "reply created"

# 6. logout
curl -fsS -X POST "$BASE/auth/logout" -H "$AUTH" >/dev/null
echo "  ✓ logged out"; pass=$((pass+1))

# 7. captured token must now be rejected
REVOKED_CODE=$(curl -fsS -o /dev/null -w '%{http_code}' "$BASE/auth/me" -H "$AUTH" || true)
check "$REVOKED_CODE" "401" "captured token rejected after logout (session revoked)"

echo ""
if [ "$fail" -eq 0 ]; then echo "✅ SMOKE PASSED — $pass checks"; exit 0; else echo "❌ SMOKE FAILED — $fail of $((pass+fail)) checks failed"; exit 1; fi
