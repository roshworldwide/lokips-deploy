#!/usr/bin/env bash
# Phase 5 gate: exercise the AWS stack THROUGH THE REAL HOSTNAME, before DNS
# changes, by pinning api.lokips.com to the ALB with curl --resolve. Compares
# the answers with the live Fly stack. Read-only: no accounts or posts are
# created.
#
#   bash 09_precutover_check.sh
. "$(dirname "$0")/_lib.sh"
need aws curl jq dig
ALB="$(tf_out alb_dns_name)"
HOST="api.lokips.com"
ALB_IP="$(dig +short "$ALB" | head -1)"
[ -n "$ALB_IP" ] || die "ALB has no address yet"

aws_curl() { curl -sS --max-time 15 --resolve "$HOST:443:$ALB_IP" "https://$HOST$1" "${@:2}"; }
fly_curl() { curl -sS --max-time 15 "https://$HOST$1" "${@:2}"; }

pass=0; fail=0
check() { if [ "$1" = "$2" ]; then ok "$3"; pass=$((pass+1)); else warn "FAIL $3 (aws=$1 fly=$2)"; fail=$((fail+1)); fi; }

log "TLS certificate on the ALB is for $HOST"
aws_curl /health -o /dev/null -w '%{ssl_verify_result}\n' | grep -q '^0$' && ok "cert valid" || { warn "cert not valid for $HOST — is ACM validated?"; fail=$((fail+1)); }

log "health"
check "$(aws_curl /health | jq -r .ok)" "true" "/health ok"

log "public endpoints: AWS vs Fly must agree"
for path in "/api/v1/tools?limit=1" "/api/v1/trending/topics" "/api/v1/posts/news?limit=1"; do
  a="$(aws_curl "$path" -o /dev/null -w '%{http_code}')"
  f="$(fly_curl "$path" -o /dev/null -w '%{http_code}')"
  check "$a" "$f" "status $path"
done
check "$(aws_curl '/api/v1/tools?limit=1' | jq -r '.searchMeta.total // .total // (.tools|length)')" \
      "$(fly_curl '/api/v1/tools?limit=1' | jq -r '.searchMeta.total // .total // (.tools|length)')" "tools count identical"

log "auth surface answers (no account created)"
check "$(aws_curl '/api/v1/auth/exists?email=nobody@example.com' -o /dev/null -w '%{http_code}')" \
      "$(fly_curl '/api/v1/auth/exists?email=nobody@example.com' -o /dev/null -w '%{http_code}')" "auth/exists"
check "$(aws_curl /api/v1/auth/login -X POST -H 'Content-Type: application/json' -d '{"email":"nobody@example.com","password":"x"}' -o /dev/null -w '%{http_code}')" "401" "bad login → 401"

log "media through CloudFront"
BASE="$(tf_out media_public_base_url)"
FIRST="$(aws s3api list-objects-v2 --bucket "$(tf_out media_bucket)" --max-items 1 --query 'Contents[0].Key' --output text 2>/dev/null || true)"
if [ -n "$FIRST" ] && [ "$FIRST" != "None" ]; then
  check "$(curl -sS -o /dev/null -w '%{http_code}' "$BASE/$FIRST")" "200" "sample object served by CloudFront"
else
  warn "media bucket empty (run 05_sync_media.sh)"
fi

log "latency (10 × /health)"
for i in 1 2 3 4 5 6 7 8 9 10; do aws_curl /health -o /dev/null -w '%{time_total}\n'; done | awk '{s+=$1} END {printf "  avg %.0f ms via ALB\n", s/NR*1000}'

echo
[ "$fail" -eq 0 ] && ok "$pass checks passed — safe to flip DNS" || die "$fail check(s) failed — do NOT cut over yet"
