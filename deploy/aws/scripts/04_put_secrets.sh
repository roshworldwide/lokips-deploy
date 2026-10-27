#!/usr/bin/env bash
# Writes the application secrets to Secrets Manager from a local JSON file.
# The file is gitignored and is never echoed. Values must NOT be pasted into
# chat — every secret pasted into a chat transcript has to be rotated again.
#
#   bash 04_put_secrets.sh [path]      default: deploy/aws/secrets.prod.json
#
# This is also the moment to rotate: generate NEW Resend/OpenAI/JWT values
# here rather than copying the ones currently on Fly (the Fly ones were
# exposed in transcripts on 2026-07-23/26 and 2026-08-10).
. "$(dirname "$0")/_lib.sh"
need aws jq
FILE="${1:-$AWS_DIR/secrets.prod.json}"
[ -f "$FILE" ] || die "missing $FILE — copy secrets.prod.json.example and fill it in (chmod 600)"
jq -e 'type == "object"' "$FILE" >/dev/null || die "$FILE is not a JSON object"

MISSING="$(jq -r 'to_entries[] | select(.value == "" or .value == "CHANGE_ME") | .key' "$FILE")"
[ -z "$MISSING" ] || { warn "still placeholder:"; echo "$MISSING" | sed 's/^/   /'; confirm "Continue with the placeholders above left as-is?"; }

ARN="$(tf_out app_secret_arn)"
log "putting $(jq 'length' "$FILE") keys into $ARN"
aws secretsmanager put-secret-value --secret-id "$ARN" --secret-string "file://$FILE" --query VersionId --output text >/dev/null
ok "secrets stored (keys: $(jq -r 'keys | join(", ")' "$FILE"))"
echo "Tasks pick up new values on their next start: bash 08_deploy.sh <same-image> forces a rolling restart."
