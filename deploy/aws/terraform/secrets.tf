# Application secrets.
#
# One JSON secret holds every sensitive env var (the same names that are set
# on Fly today). Terraform creates the container with a placeholder and then
# IGNORES the value, so real values are only ever written with
# scripts/03_put_secrets.sh (reads from a local file / stdin — never pasted
# into a chat or shell argument).

locals {
  app_secret_keys = [
    "JWT_SECRET",
    "BANKING_ENC_KEY",
    "RESEND_API_KEY",
    "OPENAI_API_KEY",
    "SUPABASE_URL",              # keep while Supabase Storage is still the media backend
    "SUPABASE_SERVICE_ROLE_KEY", # idem
    "APNS_KEY",                  # PEM contents (multi-line ok)
    "APNS_KEY_ID",
    "APNS_TEAM_ID",
    "APNS_BUNDLE_ID",
    "APNS_PRODUCTION",
    "APP_BASE_URL",
    "CORS_ORIGIN",
    "EMAIL_FROM",
    "WORK_ENABLED", # fork-only flag; harmless for this repo's build
  ]
}

resource "aws_secretsmanager_secret" "app" {
  name                    = "${local.name}/app"
  description             = "Lokips API runtime secrets (JSON, one key per env var)"
  recovery_window_in_days = 7
}

resource "aws_secretsmanager_secret_version" "app" {
  secret_id     = aws_secretsmanager_secret.app.id
  secret_string = jsonencode({ for k in local.app_secret_keys : k => "CHANGE_ME" })

  lifecycle {
    ignore_changes = [secret_string]
  }
}
