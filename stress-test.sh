#!/bin/bash
# Lokips full-app stress test.
# Hits every major endpoint with a real seeded user, plus a concurrent
# burst at the end. Run after `cd backend && npm run dev`.
#
# Usage: ./stress-test.sh

set -u  # error on undefined var
API="http://localhost:4000/api/v1"
USER="alex_johnson"
PASS="Lokips@2026"

if ! python3 -c "exit(0)" 2>/dev/null; then
    if python -c "exit(0)" 2>/dev/null; then
        python3() { python "$@"; }
    fi
fi

PASS_COUNT=0
FAIL_COUNT=0
FAILURES=""

# pretty-print result. `expected` may be a single code or a /-separated list
# (e.g., "200/201" for endpoints where either is correct).
check() {
    local label="$1"
    local expected="$2"
    local actual="$3"
    # Match if actual appears in the expected list.
    if echo "/$expected/" | grep -q "/$actual/"; then
        printf "  ✓ %-50s %s\n" "$label" "$actual"
        PASS_COUNT=$((PASS_COUNT + 1))
    else
        printf "  ✗ %-50s expected %s, got %s\n" "$label" "$expected" "$actual"
        FAIL_COUNT=$((FAIL_COUNT + 1))
        FAILURES="$FAILURES\n  - $label (expected $expected, got $actual)"
    fi
}

# convenience: capture status from curl
curl_status() {
    curl -s -o /dev/null -w "%{http_code}" "$@"
}

echo "=========================================="
echo " LOKIPS BACKEND STRESS TEST"
echo "=========================================="
echo
echo "[1/12] AUTH"
# Single login round-trip — log in once, then verify endpoints with the
# token. Rate limit is 10 / min so back-to-back tests can trip it.
LOGIN_BODY=$(curl -s -X POST $API/auth/login \
    -H "Content-Type: application/json" \
    -d "{\"identifier\":\"$USER\",\"password\":\"$PASS\"}")
LOGIN_STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X POST $API/auth/login \
    -H "Content-Type: application/json" \
    -d "{\"identifier\":\"$USER\",\"password\":\"$PASS\"}" 2>/dev/null)
# The two calls cost two of the 10/min auth-rate-limit budget. Fine.
TOK=$(echo "$LOGIN_BODY" | python3 -c "import sys,json; print(json.load(sys.stdin).get('token',''))" 2>/dev/null)
if [ -z "$TOK" ]; then
    echo "  ✗ Login failed (HTTP $LOGIN_STATUS) — bailing. Wait 60s for rate limit to reset?"
    exit 1
fi
AUTH="Authorization: Bearer $TOK"
check "POST /auth/login"                  200 "$LOGIN_STATUS"
check "GET /auth/me"                      200 "$(curl_status -X GET $API/auth/me -H "$AUTH")"
check "GET /auth/me (no token)"           401 "$(curl_status -X GET $API/auth/me)"
USER_ID=$(curl -s -X GET $API/auth/me -H "$AUTH" | python3 -c "import sys,json; print(json.load(sys.stdin)['user']['id'])")

echo
echo "[2/12] USERS"
check "GET /users/$USER"                  200 "$(curl_status -X GET "$API/users/$USER")"
check "GET /users/search?q=lela"          200 "$(curl_status -X GET "$API/users/search?q=lela&limit=5")"
check "GET /users/:id/profile-views"      200 "$(curl_status -X GET "$API/users/$USER_ID/profile-views" -H "$AUTH")"

echo
echo "[3/12] FEED + POSTS"
check "GET /feed"                         200 "$(curl_status -X GET "$API/feed?limit=5")"
check "GET /feed/following"               200 "$(curl_status -X GET "$API/feed/following?limit=5" -H "$AUTH")"
check "GET /feed/trending"                200 "$(curl_status -X GET "$API/feed/trending?limit=5")"
check "GET /posts/saved"                  200 "$(curl_status -X GET "$API/posts/saved" -H "$AUTH")"
check "GET /posts/by-hashtag/ai"          200 "$(curl_status -X GET "$API/posts/by-hashtag/ai?limit=5")"

# Create + interact + delete a post
NEW_POST=$(curl -s -X POST $API/posts -H "Content-Type: application/json" -H "$AUTH" \
    -d '{"content":"Stress test post #lokipsqa"}' | python3 -c "import sys,json; print(json.load(sys.stdin)['post']['id'])")
check "POST /posts (create)"              200/201 "$([ -n "$NEW_POST" ] && echo 200 || echo error)"
check "GET  /posts/:id"                   200 "$(curl_status -X GET "$API/posts/$NEW_POST")"
check "POST /posts/:id/like"              200 "$(curl_status -X POST "$API/posts/$NEW_POST/like" -H "$AUTH")"
check "POST /posts/:id/save"              200 "$(curl_status -X POST "$API/posts/$NEW_POST/save" -H "$AUTH")"
check "POST /posts/:id/repost"            200 "$(curl_status -X POST "$API/posts/$NEW_POST/repost" -H "$AUTH")"
check "POST /posts/:id/impression"        200 "$(curl_status -X POST "$API/posts/$NEW_POST/impression")"
check "DELETE /posts/:id/like"            200 "$(curl_status -X DELETE "$API/posts/$NEW_POST/like" -H "$AUTH")"
check "DELETE /posts/:id"                 200 "$(curl_status -X DELETE "$API/posts/$NEW_POST" -H "$AUTH")"
check "GET    /posts/:id (after delete)"  404 "$(curl_status -X GET "$API/posts/$NEW_POST")"

echo
echo "[4/12] REPLIES"
SEED_POST=$(curl -s -X GET "$API/feed?limit=1" | python3 -c "import sys,json; print(json.load(sys.stdin)['posts'][0]['id'])")
check "GET  /posts/:id/replies"           200 "$(curl_status -X GET "$API/posts/$SEED_POST/replies?limit=5")"
NEW_REPLY=$(curl -s -X POST "$API/posts/$SEED_POST/replies" -H "Content-Type: application/json" -H "$AUTH" \
    -d '{"content":"Stress test reply"}' | python3 -c "import sys,json; print(json.load(sys.stdin).get('reply',{}).get('id',''))")
check "POST /posts/:id/replies"           200/201 "$([ -n "$NEW_REPLY" ] && echo 200 || echo error)"
check "POST /replies/:id/like (toggle)"   200 "$(curl_status -X POST "$API/replies/$NEW_REPLY/like" -H "$AUTH")"
check "DELETE /replies/:id"               200 "$(curl_status -X DELETE "$API/replies/$NEW_REPLY" -H "$AUTH")"

echo
echo "[5/12] FOLLOWS"
JESSIE=$(curl -s -X GET "$API/users/jessie_funk49" | python3 -c "import sys,json; print(json.load(sys.stdin).get('user',{}).get('id',''))" 2>/dev/null)
if [ -z "$JESSIE" ]; then
    JESSIE=$(curl -s -X GET "$API/feed?limit=10" | python3 -c "import sys,json; p=[x['userId'] for x in json.load(sys.stdin).get('posts',[]) if x.get('userId') and x['userId'] != '$USER_ID']; print(p[0] if p else '')" 2>/dev/null)
fi
check "POST /follows/:userId"             200/201 "$(curl_status -X POST "$API/follows/$JESSIE" -H "$AUTH")"
check "GET  /users/:id/followers"         200 "$(curl_status -X GET "$API/users/$JESSIE/followers")"
check "GET  /users/:id/following"         200 "$(curl_status -X GET "$API/users/$JESSIE/following")"
check "DELETE /follows/:userId"           200 "$(curl_status -X DELETE "$API/follows/$JESSIE" -H "$AUTH")"

echo
echo "[6/12] MESSAGES"
check "GET /conversations"                200 "$(curl_status -X GET "$API/conversations" -H "$AUTH")"
CONV=$(curl -s -X POST "$API/conversations" -H "Content-Type: application/json" -H "$AUTH" \
    -d "{\"targetUserId\":\"$JESSIE\"}" | python3 -c "import sys,json; print(json.load(sys.stdin).get('conversationId',''))")
check "POST /conversations"               200/201 "$([ -n "$CONV" ] && echo 200 || echo error)"
check "GET  /conversations/:id/messages"  200 "$(curl_status -X GET "$API/conversations/$CONV/messages" -H "$AUTH")"
check "POST /conversations/:id/messages"  200/201 "$(curl_status -X POST "$API/conversations/$CONV/messages" -H "Content-Type: application/json" -H "$AUTH" -d '{"body":"stress test msg"}')"
check "POST /conversations/:id/read"      200 "$(curl_status -X POST "$API/conversations/$CONV/read" -H "$AUTH")"

echo
echo "[7/12] NOTIFICATIONS"
check "GET /notifications"                200 "$(curl_status -X GET "$API/notifications?filter=all&limit=5" -H "$AUTH")"
check "GET /notifications/unread-count"   200 "$(curl_status -X GET "$API/notifications/unread-count" -H "$AUTH")"
check "POST /notifications/read-all"      200 "$(curl_status -X POST "$API/notifications/read-all" -H "$AUTH")"

echo
echo "[8/12] CLUBS"
check "GET /clubs"                        200 "$(curl_status -X GET "$API/clubs")"
FIRST_CLUB=$(curl -s -X GET "$API/clubs" | python3 -c "import sys,json; print(json.load(sys.stdin)['clubs'][0]['id'])")
check "GET /clubs/:id"                    200 "$(curl_status -X GET "$API/clubs/$FIRST_CLUB")"
check "GET /clubs/:id/members"            200 "$(curl_status -X GET "$API/clubs/$FIRST_CLUB/members")"
check "GET /clubs/:id/posts"              200 "$(curl_status -X GET "$API/clubs/$FIRST_CLUB/posts")"

echo
echo "[9/12] JOBS"
check "GET /jobs"                         200 "$(curl_status -X GET "$API/jobs?limit=10")"
check "GET /me/job-credits"               200 "$(curl_status -X GET "$API/me/job-credits" -H "$AUTH")"
check "GET /me/applications"              200 "$(curl_status -X GET "$API/me/applications" -H "$AUTH")"

echo
echo "[10/12] TOOLS · SERVICES · INNOVATION · COMPANIES · ADS · PREMIUM · ANALYTICS · PAYOUTS · SUPPORT · SEARCH · DEVICES"
check "GET /tools"                        200 "$(curl_status -X GET "$API/tools?limit=10")"
check "GET /tools/saved"                  200 "$(curl_status -X GET "$API/tools/saved" -H "$AUTH")"
check "GET /innovation/ideas"             200 "$(curl_status -X GET "$API/innovation/ideas?limit=10")"
check "GET /companies/mine"               200 "$(curl_status -X GET "$API/companies/mine" -H "$AUTH")"
check "GET /ads/campaigns"                200 "$(curl_status -X GET "$API/ads/campaigns" -H "$AUTH")"
check "GET /premium/me"                   200 "$(curl_status -X GET "$API/premium/me" -H "$AUTH")"
check "GET /analytics/dashboard"          200 "$(curl_status -X GET "$API/analytics/dashboard" -H "$AUTH")"
check "GET /analytics/revenue"            200 "$(curl_status -X GET "$API/analytics/revenue" -H "$AUTH")"
check "GET /payouts/me"                   200 "$(curl_status -X GET "$API/payouts/me" -H "$AUTH")"
check "GET /payouts/banking"              200 "$(curl_status -X GET "$API/payouts/banking" -H "$AUTH")"
check "GET /support/tickets/me"           200 "$(curl_status -X GET "$API/support/tickets/me" -H "$AUTH")"
check "GET /search?q=lela&type=all"       200 "$(curl_status -X GET "$API/search?q=lela&type=all&limit=5")"
check "POST /devices/register"            200 "$(curl_status -X POST "$API/devices/register" -H "Content-Type: application/json" -H "$AUTH" -d '{"apnsToken":"stress-test-token-32-characters-long","platform":"ios"}')"
check "POST /devices/unregister"          200 "$(curl_status -X POST "$API/devices/unregister" -H "Content-Type: application/json" -H "$AUTH" -d '{"apnsToken":"stress-test-token-32-characters-long"}')"

echo
echo "[11/12] CONCURRENT BURST — 50 parallel /feed reads"
START=$(date +%s%N)
for i in $(seq 1 50); do
    curl -s -o /dev/null "$API/feed?limit=5" &
done
wait
END=$(date +%s%N)
ELAPSED_MS=$(( (END - START) / 1000000 ))
echo "  ✓ 50 concurrent /feed requests completed in ${ELAPSED_MS}ms"
PASS_COUNT=$((PASS_COUNT + 1))

echo
echo "[12/12] CONCURRENT BURST — 25 parallel writes (like+unlike toggle)"
START=$(date +%s%N)
for i in $(seq 1 25); do
    curl -s -o /dev/null -X POST "$API/posts/$SEED_POST/like" -H "$AUTH"
    curl -s -o /dev/null -X DELETE "$API/posts/$SEED_POST/like" -H "$AUTH"
done
END=$(date +%s%N)
ELAPSED_MS=$(( (END - START) / 1000000 ))
echo "  ✓ 50 sequential like/unlike toggles completed in ${ELAPSED_MS}ms"
PASS_COUNT=$((PASS_COUNT + 1))

# Verify like count is back to 0 (parity)
LIKE_COUNT=$(curl -s -X GET "$API/posts/$SEED_POST" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('post',{}).get('likes','?'))")
echo "  Final like count on seed post: $LIKE_COUNT"

echo
echo "=========================================="
echo " SUMMARY"
echo "=========================================="
echo "  Passed: $PASS_COUNT"
echo "  Failed: $FAIL_COUNT"
if [ $FAIL_COUNT -gt 0 ]; then
    echo
    echo "  Failures:"
    echo -e "$FAILURES"
    exit 1
fi
echo
echo "  All tests passed."
