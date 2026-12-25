output "function_name" {
  description = "Name of the container-based Lambda function."
  value       = aws_lambda_function.container[0].function_name
}

output "function_arn" {
  description = "ARN of the container-based Lambda function."
  value       = aws_lambda_function.container[0].arn
}
