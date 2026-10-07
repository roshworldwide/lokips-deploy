#!/usr/bin/env bash
# One-time setup, run from a machine with AWS admin creds (NOT on the instance).
# When the RDS master secret rotates, EventBridge tells the instance (via SSM
# Run Command) to run sync-db-password.sh, so the backend picks up the new
# password with no manual step.
#
# Prereqs:
#  - RDS master password is managed in Secrets Manager (RDS > Configuration >
#    "Master Credentials ARN"), or your own secret holding {username,password}.
#  - A CloudTrail trail is on in ap-south-1 (Secrets Manager rotation events
#    reach EventBridge through CloudTrail).
#  - The instance is SSM-managed (AmazonSSMManagedInstanceCore on its role) and
#    the role may secretsmanager:GetSecretValue on $SECRET_ARN.
#
# Usage: SECRET_ARN=arn:aws:secretsmanager:... bash eventbridge-setup.sh
set -euo pipefail
: "${SECRET_ARN:?set SECRET_ARN}"
REGION=ap-south-1
INSTANCE_ID=i-0ff4ea4da1a7bf3a3
RULE=lokips-rds-secret-rotated
ROLE=lokips-eventbridge-ssm
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)

aws iam create-role --role-name "$ROLE" --assume-role-policy-document '{
  "Version":"2012-10-17","Statement":[{"Effect":"Allow",
  "Principal":{"Service":"events.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
aws iam put-role-policy --role-name "$ROLE" --policy-name send-command --policy-document "{
  \"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"ssm:SendCommand\",
  \"Resource\":[\"arn:aws:ssm:$REGION::document/AWS-RunShellScript\",
  \"arn:aws:ec2:$REGION:$ACCOUNT:instance/$INSTANCE_ID\"]}]}"

aws events put-rule --region $REGION --name "$RULE" --event-pattern "{
  \"source\":[\"aws.secretsmanager\"],
  \"detail-type\":[\"AWS Service Event via CloudTrail\"],
  \"detail\":{\"eventSource\":[\"secretsmanager.amazonaws.com\"],
  \"eventName\":[\"RotationSucceeded\"],
  \"additionalEventData\":{\"SecretId\":[\"$SECRET_ARN\"]}}}"

aws events put-targets --region $REGION --rule "$RULE" --targets "[{
  \"Id\":\"sync\",\"Arn\":\"arn:aws:ssm:$REGION::document/AWS-RunShellScript\",
  \"RoleArn\":\"arn:aws:iam::$ACCOUNT:role/$ROLE\",
  \"Input\":\"{\\\"commands\\\":[\\\"bash /home/ubuntu/lokips/deploy/ec2/sync-db-password.sh $SECRET_ARN\\\"]}\",
  \"RunCommandParameters\":{\"RunCommandTargets\":[{\"Key\":\"InstanceIds\",\"Values\":[\"$INSTANCE_ID\"]}]}}]"
echo "done. Test: aws secretsmanager rotate-secret --secret-id $SECRET_ARN --region $REGION"
