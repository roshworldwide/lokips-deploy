#!/usr/bin/env bash
# Phase 1 step 0: verify tooling + AWS credentials, create the Terraform state
# bucket (versioned + encrypted), write terraform.tfvars if missing.
. "$(dirname "$0")/_lib.sh"

need aws terraform rclone pg_dump pg_restore psql docker flyctl jq curl

log "AWS identity"
aws sts get-caller-identity --output table || die "AWS credentials invalid. Run: aws configure  (use an IAM user/role with AdministratorAccess for the migration; downgrade afterwards)"
REGION="$(aws configure get region || true)"
[ -n "$REGION" ] || { warn "no default region configured; using ap-south-1"; export AWS_DEFAULT_REGION=ap-south-1; REGION=ap-south-1; }
ACCOUNT="$(aws sts get-caller-identity --query Account --output text)"
ok "account $ACCOUNT, region $REGION"

STATE_BUCKET="lokips-terraform-state"
if aws s3api head-bucket --bucket "$STATE_BUCKET" 2>/dev/null; then
  ok "state bucket exists"
else
  log "creating state bucket $STATE_BUCKET"
  aws s3api create-bucket --bucket "$STATE_BUCKET" --region "$REGION" \
    --create-bucket-configuration LocationConstraint="$REGION" >/dev/null
  aws s3api put-bucket-versioning --bucket "$STATE_BUCKET" --versioning-configuration Status=Enabled
  aws s3api put-bucket-encryption --bucket "$STATE_BUCKET" \
    --server-side-encryption-configuration '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'
  aws s3api put-public-access-block --bucket "$STATE_BUCKET" \
    --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
  ok "state bucket created (versioned, encrypted, private)"
fi

if [ ! -f "$TF_DIR/terraform.tfvars" ]; then
  cp "$TF_DIR/terraform.tfvars.example" "$TF_DIR/terraform.tfvars"
  warn "wrote $TF_DIR/terraform.tfvars from the example — edit alert_email and container_image before applying"
fi
[ -f "$ENV_FILE" ] || { cp "$AWS_DIR/.env.migration.example" "$ENV_FILE"; warn "wrote $ENV_FILE — fill in the Supabase values before running the backup"; }

log "terraform init"
terraform -chdir="$TF_DIR" init -input=false >/dev/null && ok "terraform initialised"
echo
echo "Next: bash deploy/aws/scripts/01_backup_supabase.sh"
