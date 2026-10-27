variable "region" {
  description = "AWS region. ap-south-1 (Mumbai) matches where the Supabase project already lives."
  type        = string
  default     = "ap-south-1"
}

variable "environment" {
  type    = string
  default = "prod"
}

# ---------- DNS / TLS ----------

variable "api_domain" {
  description = "Public API hostname the mobile apps and web are hard-wired to."
  type        = string
  default     = "api.lokips.com"
}

variable "media_domain" {
  description = "Optional custom hostname for the media CDN. Leave empty to use the *.cloudfront.net domain (no extra cert needed)."
  type        = string
  default     = ""
}

variable "route53_zone_id" {
  description = "Hosted zone for lokips.com IF DNS is on Route 53. Leave empty when DNS lives elsewhere; ACM validation CNAMEs are then printed as outputs for you to add by hand."
  type        = string
  default     = ""
}

# ---------- Database ----------

variable "db_instance_class" {
  type    = string
  default = "db.t4g.medium" # 2 vCPU / 4 GiB — ample for 10k users
}

variable "db_multi_az" {
  description = "Standby replica in a second AZ (automatic failover). Doubles the RDS cost; recommended for production."
  type        = bool
  default     = true
}

variable "db_allocated_storage_gb" {
  type    = number
  default = 50
}

variable "db_max_allocated_storage_gb" {
  description = "Storage autoscaling ceiling."
  type        = number
  default     = 200
}

variable "db_name" {
  type    = string
  default = "lokips"
}

variable "db_username" {
  type    = string
  default = "lokips_admin"
}

variable "db_backup_retention_days" {
  type    = number
  default = 14
}

# ---------- Compute ----------

variable "container_image" {
  description = "Full image URI to run. Start with the exact production image copied from Fly (scripts/06_push_image.sh prints it)."
  type        = string
}

variable "container_port" {
  type    = number
  default = 4000
}

variable "task_cpu" {
  type    = number
  default = 512 # 0.5 vCPU
}

variable "task_memory" {
  type    = number
  default = 1024 # 1 GiB
}

variable "desired_count" {
  description = "Start at 1 while the image still runs the hourly lifecycle job without a lock; raise to 2 once the advisory-lock build is deployed."
  type        = number
  default     = 1
}

variable "min_count" {
  type    = number
  default = 1
}

variable "max_count" {
  type    = number
  default = 4
}

# Non-secret runtime configuration. Anything sensitive goes in Secrets Manager (secrets.tf).
variable "app_environment" {
  description = "Plain environment variables for the container."
  type        = map(string)
  default = {
    NODE_ENV                = "production"
    PORT                    = "4000"
    HOST                    = "0.0.0.0"
    UPLOAD_DIR              = "/app/uploads"
    PG_POOL_MAX             = "10"
    EMAIL_ENABLED           = "true"
    SUPABASE_STORAGE_BUCKET = "media"
  }
}

# ---------- Cache (optional) ----------

variable "enable_redis" {
  description = "ElastiCache Valkey node for a shared rate-limit store. Not required at 10k users; per-instance limits are acceptable."
  type        = bool
  default     = false
}

# ---------- Alerts ----------

variable "alert_email" {
  description = "Where CloudWatch alarms and the budget alert are sent."
  type        = string
}

variable "monthly_budget_usd" {
  type    = number
  default = 300
}
