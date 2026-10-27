#!/usr/bin/env bash
# Phase 4b: run a given image on ECS (rolling deploy; the circuit breaker
# auto-rolls back if the new tasks never become healthy).
#
#   bash 08_deploy.sh <image-uri>            deploy
#   bash 08_deploy.sh --rollback             redeploy the previously running image
#
# Every deploy records the previous image in .image_history so any earlier
# build can be restored with a single command.
. "$(dirname "$0")/_lib.sh"
need aws terraform jq
HIST="$AWS_DIR/.image_history"
CURRENT="$(grep -E '^container_image' "$TF_DIR/terraform.tfvars" | sed 's/.*= *"\(.*\)"/\1/' || true)"

if [ "${1:-}" = "--rollback" ]; then
  IMAGE="$(tail -1 "$HIST" 2>/dev/null | cut -d' ' -f2)"
  [ -n "$IMAGE" ] || die "no previous image recorded in $HIST"
  warn "rolling back to $IMAGE"
else
  IMAGE="${1:?usage: 08_deploy.sh <image-uri> | --rollback}"
fi

[ -n "$CURRENT" ] && [ "$CURRENT" != "$IMAGE" ] && echo "$(date -u +%FT%TZ) $CURRENT" >> "$HIST"
# keep tfvars as the single source of truth for the running image
if grep -qE '^container_image' "$TF_DIR/terraform.tfvars"; then
  sed -i '' "s|^container_image.*|container_image = \"$IMAGE\"|" "$TF_DIR/terraform.tfvars"
else
  echo "container_image = \"$IMAGE\"" >> "$TF_DIR/terraform.tfvars"
fi

log "terraform plan (task definition + service only) — review, then approve"
terraform -chdir="$TF_DIR" apply -input=false \
  -target=aws_ecs_task_definition.api -target=aws_ecs_service.api

CLUSTER="$(tf_out ecs_cluster)"; SERVICE="$(tf_out ecs_service)"; REGION="$(aws_region)"
log "waiting for the service to become stable (new tasks healthy, old ones drained)"
aws ecs wait services-stable --region "$REGION" --cluster "$CLUSTER" --services "$SERVICE" \
  && ok "deployed $IMAGE" || die "service did not stabilise — the circuit breaker should have rolled back; check ECS → service → Events"

ALB="$(tf_out alb_dns_name)"
log "health via the ALB"
curl -sS --max-time 10 -k "https://$ALB/health" -H "Host: api.lokips.com" && echo
