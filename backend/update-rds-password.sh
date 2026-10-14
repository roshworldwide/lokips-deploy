#!/usr/bin/env bash
# Run this FIRST whenever production can't reach the database (28P01 "password
# authentication failed", ECONNREFUSED/timeouts, every DB route 500ing).
#
# Runs ON the EC2 instance. Compares the password in .env.production's
# DATABASE_URL with the current one in Secrets Manager. Same -> says so and
# exits 0 (the password isn't your problem; go debug network/RDS status).
# Different -> hands off to deploy/ec2/sync-db-password.sh, which rewrites
# DATABASE_URL and recreates the backend.
#
# Usage: update-rds-password.sh <secret-arn-or-name>   (or set RDS_SECRET_ID)
set -euo pipefail
SECRET_ID="${1:-${RDS_SECRET_ID:-}}"
[ -n "$SECRET_ID" ] || { echo "usage: $0 <secret-arn-or-name> (or set RDS_SECRET_ID)" >&2; exit 2; }
EC2="$(cd "$(dirname "$0")/../deploy/ec2" && pwd)"

# Never prints either password.
rc=0
SECRET_ID="$SECRET_ID" ENV="$EC2/.env.production" python3 - <<'PY' || rc=$?
import json, os, re, subprocess, sys, urllib.parse
s = json.loads(subprocess.check_output(["aws", "secretsmanager", "get-secret-value",
    "--region", "ap-south-1", "--secret-id", os.environ["SECRET_ID"],
    "--query", "SecretString", "--output", "text"]))
m = re.search(r"^DATABASE_URL=(.+)$", open(os.environ["ENV"]).read(), re.M)
assert m, "DATABASE_URL not found in .env.production"
cur = urllib.parse.unquote(urllib.parse.urlsplit(m.group(1).strip("\"'")).password or "")
sys.exit(0 if cur == s["password"] else 10)
PY
case $rc in
  0)  echo "DATABASE_URL already matches the secret - password is not the problem." ;;
  10) echo "Password changed in Secrets Manager - syncing DATABASE_URL and recreating backend..."
      bash "$EC2/sync-db-password.sh" "$SECRET_ID" ;;
  *)  echo "check failed (aws/secret/.env.production problem, see above)" >&2; exit "$rc" ;;
esac
