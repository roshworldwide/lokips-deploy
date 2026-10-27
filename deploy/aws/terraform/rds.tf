# RDS for PostgreSQL 16 + RDS Proxy.
#
# Safety features that are ON:
#   - deletion_protection      : `terraform destroy` cannot remove the instance
#   - skip_final_snapshot=false: a snapshot is always taken if it is ever deleted
#   - 14-day automated backups + point-in-time recovery
#   - Multi-AZ standby (var.db_multi_az)
#   - storage encrypted, TLS enforced by the proxy
#
# The master password is generated and rotated by RDS itself and lives in
# Secrets Manager (manage_master_user_password) — it is never in tfvars.

resource "aws_db_subnet_group" "main" {
  name       = local.name
  subnet_ids = aws_subnet.private[*].id
}

resource "aws_db_parameter_group" "pg16" {
  name   = "${local.name}-pg16"
  family = "postgres16"

  # Same behaviour Supabase's pooler gave us: encrypted connections only.
  parameter {
    name  = "rds.force_ssl"
    value = "1"
  }
  # Log slow statements (>500ms) so we can see what needs an index as we grow.
  parameter {
    name  = "log_min_duration_statement"
    value = "500"
  }
}

resource "aws_db_instance" "main" {
  identifier = local.name

  engine                     = "postgres"
  engine_version             = "16"
  auto_minor_version_upgrade = true
  instance_class             = var.db_instance_class
  allocated_storage          = var.db_allocated_storage_gb
  max_allocated_storage      = var.db_max_allocated_storage_gb
  storage_type               = "gp3"
  storage_encrypted          = true

  db_name                     = var.db_name
  username                    = var.db_username
  manage_master_user_password = true

  db_subnet_group_name   = aws_db_subnet_group.main.name
  vpc_security_group_ids = [aws_security_group.db.id]
  parameter_group_name   = aws_db_parameter_group.pg16.name
  publicly_accessible    = false
  multi_az               = var.db_multi_az

  backup_retention_period   = var.db_backup_retention_days
  backup_window             = "20:30-21:30" # 02:00-03:00 IST
  maintenance_window        = "sun:21:30-sun:22:30"
  copy_tags_to_snapshot     = true
  deletion_protection       = true
  skip_final_snapshot       = false
  final_snapshot_identifier = "${local.name}-final"

  performance_insights_enabled          = true
  performance_insights_retention_period = 7
  enabled_cloudwatch_logs_exports       = ["postgresql", "upgrade"]

  apply_immediately = false

  lifecycle {
    # Never let a plan replace the production database.
    prevent_destroy = true
    ignore_changes  = [engine_version]
  }
}

# ---------- RDS Proxy (replaces Supabase's Supavisor pooler) ----------

data "aws_iam_policy_document" "proxy_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["rds.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "proxy" {
  name               = "${local.name}-rds-proxy"
  assume_role_policy = data.aws_iam_policy_document.proxy_assume.json
}

data "aws_iam_policy_document" "proxy_secrets" {
  statement {
    actions   = ["secretsmanager:GetSecretValue", "secretsmanager:DescribeSecret"]
    resources = [aws_db_instance.main.master_user_secret[0].secret_arn]
  }
  statement {
    actions   = ["kms:Decrypt"]
    resources = ["*"]
    condition {
      test     = "StringEquals"
      variable = "kms:ViaService"
      values   = ["secretsmanager.${var.region}.amazonaws.com"]
    }
  }
}

resource "aws_iam_role_policy" "proxy_secrets" {
  role   = aws_iam_role.proxy.id
  policy = data.aws_iam_policy_document.proxy_secrets.json
}

resource "aws_db_proxy" "main" {
  name                   = local.name
  engine_family          = "POSTGRESQL"
  role_arn               = aws_iam_role.proxy.arn
  vpc_subnet_ids         = aws_subnet.private[*].id
  vpc_security_group_ids = [aws_security_group.db.id]
  require_tls            = true
  idle_client_timeout    = 1800

  auth {
    auth_scheme = "SECRETS"
    iam_auth    = "DISABLED"
    secret_arn  = aws_db_instance.main.master_user_secret[0].secret_arn
  }
}

resource "aws_db_proxy_default_target_group" "main" {
  db_proxy_name = aws_db_proxy.main.name

  connection_pool_config {
    max_connections_percent      = 90
    max_idle_connections_percent = 50
    connection_borrow_timeout    = 120
  }
}

resource "aws_db_proxy_target" "main" {
  db_proxy_name          = aws_db_proxy.main.name
  target_group_name      = aws_db_proxy_default_target_group.main.name
  db_instance_identifier = aws_db_instance.main.identifier
}

# ---------- DATABASE_URL for the app ----------
# Built from the RDS-managed master secret and stored as its own secret so the
# task definition can inject it. Note: this value also lands in Terraform
# state — the state bucket is encrypted and private for that reason.

data "aws_secretsmanager_secret_version" "db_master" {
  secret_id = aws_db_instance.main.master_user_secret[0].secret_arn
}

locals {
  db_master   = jsondecode(data.aws_secretsmanager_secret_version.db_master.secret_string)
  db_password = urlencode(local.db_master.password)

  # Via the proxy (what the app uses)
  database_url_proxy = "postgresql://${var.db_username}:${local.db_password}@${aws_db_proxy.main.endpoint}:5432/${var.db_name}?sslmode=require"
  # Direct (what pg_restore / bulk work uses — proxies dislike long transactions)
  database_url_direct = "postgresql://${var.db_username}:${local.db_password}@${aws_db_instance.main.address}:5432/${var.db_name}?sslmode=require"
}

resource "aws_secretsmanager_secret" "database_url" {
  name                    = "${local.name}/DATABASE_URL"
  recovery_window_in_days = 7
}

resource "aws_secretsmanager_secret_version" "database_url" {
  secret_id     = aws_secretsmanager_secret.database_url.id
  secret_string = local.database_url_proxy
}

resource "aws_secretsmanager_secret" "database_url_direct" {
  name                    = "${local.name}/DATABASE_URL_DIRECT"
  recovery_window_in_days = 7
}

resource "aws_secretsmanager_secret_version" "database_url_direct" {
  secret_id     = aws_secretsmanager_secret.database_url_direct.id
  secret_string = local.database_url_direct
}

# ---------- Optional shared cache for rate limiting ----------

resource "aws_elasticache_subnet_group" "redis" {
  count      = var.enable_redis ? 1 : 0
  name       = "${local.name}-redis"
  subnet_ids = aws_subnet.private[*].id
}

resource "aws_elasticache_cluster" "redis" {
  count                = var.enable_redis ? 1 : 0
  cluster_id           = "${local.name}-redis"
  engine               = "valkey"
  engine_version       = "8.0"
  node_type            = "cache.t4g.micro"
  num_cache_nodes      = 1
  port                 = 6379
  subnet_group_name    = aws_elasticache_subnet_group.redis[0].name
  security_group_ids   = [aws_security_group.redis[0].id]
  parameter_group_name = "default.valkey8"
}
