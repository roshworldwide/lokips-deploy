#!/usr/bin/env bash
# Runs a shell command inside the VPC (one-off Fargate task, postgres:16 image
# with psql/pg_restore) and streams its output. RDS is not reachable from the
# internet, so every direct database operation goes through this.
#
#   bash run_in_vpc.sh 'psql "$TARGET_URL" -c "select 1"'
#
# $TARGET_URL (direct RDS URL) is injected from Secrets Manager; never printed.
. "$(dirname "$0")/_lib.sh"
need aws jq
[ $# -ge 1 ] || die "usage: run_in_vpc.sh '<shell command>' [extra env KEY=VALUE ...]"
CMD="$1"; shift

CLUSTER="$(tf_out ecs_cluster)"
TASKDEF="$(tf_out migrate_task_definition)"
SUBNET="$(tf_out migrate_subnet_id)"
SG="$(tf_out migrate_security_group_id)"
LOG_GROUP="/ecs/$(tf_out ecs_cluster)-api"
REGION="$(aws_region)"

ENV_JSON='[]'
for kv in "$@"; do
  ENV_JSON="$(jq -c --arg n "${kv%%=*}" --arg v "${kv#*=}" '. + [{name:$n,value:$v}]' <<<"$ENV_JSON")"
done
OVERRIDES="$(jq -cn --arg cmd "$CMD" --argjson env "$ENV_JSON" \
  '{containerOverrides:[{name:"migrate",command:[$cmd],environment:$env}]}')"

log "starting task ($TASKDEF)"
TASK_ARN="$(aws ecs run-task --region "$REGION" --cluster "$CLUSTER" --task-definition "$TASKDEF" \
  --launch-type FARGATE --platform-version LATEST \
  --network-configuration "awsvpcConfiguration={subnets=[$SUBNET],securityGroups=[$SG],assignPublicIp=ENABLED}" \
  --overrides "$OVERRIDES" --query 'tasks[0].taskArn' --output text)"
TASK_ID="${TASK_ARN##*/}"
ok "task $TASK_ID"

aws ecs wait tasks-stopped --region "$REGION" --cluster "$CLUSTER" --tasks "$TASK_ARN" || true
EXIT="$(aws ecs describe-tasks --region "$REGION" --cluster "$CLUSTER" --tasks "$TASK_ARN" \
  --query 'tasks[0].containers[0].exitCode' --output text)"
REASON="$(aws ecs describe-tasks --region "$REGION" --cluster "$CLUSTER" --tasks "$TASK_ARN" \
  --query 'tasks[0].stoppedReason' --output text)"

log "output"
aws logs get-log-events --region "$REGION" --log-group-name "$LOG_GROUP" \
  --log-stream-name "migrate/migrate/$TASK_ID" --start-from-head \
  --query 'events[].message' --output text 2>/dev/null | sed 's/^/  /' || warn "no logs yet"

[ "$EXIT" = "0" ] && ok "task finished (exit 0)" || die "task failed (exit $EXIT): $REASON"
