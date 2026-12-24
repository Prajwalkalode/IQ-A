output "function_name" {
  description = "Name of the Lambda function."
  value       = var.use_container_images ? aws_lambda_function.container[0].function_name : aws_lambda_function.service.function_name
}

output "function_arn" {
  description = "ARN of the Lambda function."
  value       = var.use_container_images ? aws_lambda_function.container[0].arn : aws_lambda_function.service.arn
}

output "legacy_function_name" {
  description = "Name of the legacy ZIP Lambda function kept for rollback."
  value       = aws_lambda_function.service.function_name
}

output "legacy_function_arn" {
  description = "ARN of the legacy ZIP Lambda function kept for rollback."
  value       = aws_lambda_function.service.arn
}

output "container_function_name" {
  description = "Name of the Lambda container function."
  value       = "${var.function_name}-container"
}

output "container_function_arn" {
  description = "ARN of the Lambda container function."
  value       = var.create_container_function ? aws_lambda_function.container[0].arn : null
}
