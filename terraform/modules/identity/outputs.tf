output "users_table_name" {
  description = "Name of the users table."
  value       = aws_dynamodb_table.users.name
}

output "users_table_arn" {
  description = "ARN of the users table."
  value       = aws_dynamodb_table.users.arn
}

output "organizations_table_name" {
  description = "Name of the organizations table."
  value       = aws_dynamodb_table.organizations.name
}

output "organizations_table_arn" {
  description = "ARN of the organizations table."
  value       = aws_dynamodb_table.organizations.arn
}

output "organization_groups_table_name" {
  description = "Name of the organization groups table."
  value       = aws_dynamodb_table.organization_groups.name
}

output "organization_groups_table_arn" {
  description = "ARN of the organization groups table."
  value       = aws_dynamodb_table.organization_groups.arn
}

output "refresh_tokens_table_name" {
  description = "Name of the refresh tokens table."
  value       = aws_dynamodb_table.refresh_tokens.name
}

output "refresh_tokens_table_arn" {
  description = "ARN of the refresh tokens table."
  value       = aws_dynamodb_table.refresh_tokens.arn
}
