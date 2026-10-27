#!/usr/bin/env bash
# Phase 4a: put an image in ECR.
#
#   bash 07_push_image.sh --from-fly           copy the EXACT image Fly is running now (default)
#   bash 07_push_image.sh --build              build backend/ from this repo (linux/amd64)
#
# --from-fly is the safe first step: production behaviour on AWS is then
# byte-identical to production on Fly, regardless of the repo/fork question.
. "$(dirname "$0")/_lib.sh"
need aws docker flyctl jq
REGION="$(aws_region)"
ECR="$(tf_out ecr_repository_url)"
MODE="${1:---from-fly}"

log "docker login → ECR"
aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "${ECR%%/*}" >/dev/null

case "$MODE" in
  --from-fly)
    FLY_IMAGE="$(flyctl status --app "$FLY_APP" | awk -F'│' '/Image/ {gsub(/ /,"",$3); print "registry.fly.io/" $3}')"
    [ -n "$FLY_IMAGE" ] || die "could not determine the Fly image from 'flyctl status'"
    TAG="fly-${FLY_IMAGE##*:}"
    log "pulling $FLY_IMAGE"
    flyctl auth docker >/dev/null
    docker pull --platform linux/amd64 "$FLY_IMAGE"
    docker tag "$FLY_IMAGE" "$ECR:$TAG"
    ;;
  --build)
    SHA="$(git -C "$REPO_DIR" rev-parse --short HEAD)"
    TAG="git-$SHA"
    log "building backend/ → $ECR:$TAG"
    docker build --platform linux/amd64 -t "$ECR:$TAG" "$REPO_DIR/backend"
    ;;
  *) die "unknown mode $MODE";;
esac

log "pushing $ECR:$TAG"
docker push "$ECR:$TAG" | tail -1
DIGEST="$(aws ecr describe-images --region "$REGION" --repository-name "${ECR##*/}" --image-ids imageTag="$TAG" --query 'imageDetails[0].imageDigest' --output text)"
ok "pushed"
echo
echo "IMAGE=$ECR:$TAG"
echo "digest=$DIGEST"
echo "$ECR:$TAG" > "$AWS_DIR/.last_pushed_image"
echo
echo "Next: bash deploy/aws/scripts/08_deploy.sh $ECR:$TAG"
