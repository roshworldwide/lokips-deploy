#!/usr/bin/env bash
# Runs ON the EC2 instance (via SSM Run Command, fired by EventBridge when the
# RDS master secret rotates). Copies the current password from Secrets Manager
# into DATABASE_URL in .env.production and recreates the backend.
# Usage: sync-db-password.sh <secret-arn-or-name>
set -euo pipefail
SECRET_ID="${1:?secret id required}"
DIR="$(cd "$(dirname "$0")" && pwd)"
ENV="$DIR/.env.production"

SECRET_ID="$SECRET_ID" ENV="$ENV" python3 - <<'PY'
import json, os, re, subprocess, urllib.parse
raw = subprocess.check_output(["aws", "secretsmanager", "get-secret-value",
    "--region", "ap-south-1", "--secret-id", os.environ["SECRET_ID"],
    "--query", "SecretString", "--output", "text"])
s = json.loads(raw)
user, pw = urllib.parse.quote(s["username"], safe=""), urllib.parse.quote(s["password"], safe="")
path = os.environ["ENV"]
text = open(path).read()
m = re.search(r"^DATABASE_URL=\w+://[^@]*@(.+)$", text, re.M)
assert m, "DATABASE_URL not found in .env.production"
text = text.replace(m.group(0), f"DATABASE_URL=postgresql://{user}:{pw}@{m.group(1)}")
open(path, "w").write(text)
PY

cd "$DIR"
docker compose -f docker-compose.prod.yml up -d --force-recreate backend
echo "backend recreated with rotated DB password"
