output "alb_dns_name" {
  description = "Point api.lokips.com at this (CNAME, or ALIAS on Route 53) at cutover."
  value       = aws_lb.api.dns_name
}

output "alb_zone_id" {
  value = aws_lb.api.zone_id
}

output "api_cert_validation_records" {
  description = "Add these CNAMEs at your DNS provider if DNS is not on Route 53 (ACM waits up to 75 min for them)."
  value = [for dvo in aws_acm_certificate.api.domain_validation_options : {
    name  = dvo.resource_record_name
    type  = dvo.resource_record_type
    value = dvo.resource_record_value
  }]
}

output "media_cert_validation_records" {
  value = var.media_domain == "" ? [] : [for dvo in aws_acm_certificate.media[0].domain_validation_options : {
    name  = dvo.resource_record_name
    type  = dvo.resource_record_type
    value = dvo.resource_record_value
  }]
}

output "cloudfront_domain" {
  description = "If media_domain is set, CNAME it here."
  value       = aws_cloudfront_distribution.media.domain_name
}

output "media_public_base_url" {
  value = local.media_public_base_url
}

output "media_bucket" {
  value = aws_s3_bucket.media.bucket
}

output "backups_bucket" {
  value = aws_s3_bucket.backups.bucket
}

output "ecr_repository_url" {
  value = aws_ecr_repository.api.repository_url
}

output "ecs_cluster" {
  value = aws_ecs_cluster.main.name
}

output "ecs_service" {
  value = aws_ecs_service.api.name
}

output "migrate_task_definition" {
  value = aws_ecs_task_definition.migrate.family
}

output "migrate_subnet_id" {
  value = aws_subnet.public[0].id
}

output "migrate_security_group_id" {
  value = aws_security_group.migration.id
}

output "rds_endpoint" {
  value = aws_db_instance.main.address
}

output "rds_proxy_endpoint" {
  value = aws_db_proxy.main.endpoint
}

output "app_secret_arn" {
  value = aws_secretsmanager_secret.app.arn
}

output "database_url_secret_arn" {
  value = aws_secretsmanager_secret.database_url.arn
}

output "database_url_direct_secret_arn" {
  value = aws_secretsmanager_secret.database_url_direct.arn
}

output "alerts_topic_arn" {
  value = aws_sns_topic.alerts.arn
}

output "region" {
  value = var.region
}
