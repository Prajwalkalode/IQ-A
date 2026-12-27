output "identity_users_table_name" {
  description = "Name of the identity users table."
  value       = module.identity.users_table_name
}

output "identity_users_table_arn" {
  description = "ARN of the identity users table."
  value       = module.identity.users_table_arn
}

output "identity_refresh_tokens_table_name" {
  description = "Name of the identity refresh tokens table."
  value       = module.identity.refresh_tokens_table_name
}

output "identity_refresh_tokens_table_arn" {
  description = "ARN of the identity refresh tokens table."
  value       = module.identity.refresh_tokens_table_arn
}

output "identity_organization_groups_table_name" {
  description = "Name of the identity organization groups table."
  value       = module.identity.organization_groups_table_name
}

output "identity_organization_groups_table_arn" {
  description = "ARN of the identity organization groups table."
  value       = module.identity.organization_groups_table_arn
}

output "question_questions_table_name" {
  description = "Name of the question questions table."
  value       = module.question.questions_table_name
}

output "question_questions_table_arn" {
  description = "ARN of the question questions table."
  value       = module.question.questions_table_arn
}

output "quiz_sessions_table_name" {
  description = "Name of the quiz sessions table."
  value       = module.quiz.quiz_sessions_table_name
}

output "quiz_sessions_table_arn" {
  description = "ARN of the quiz sessions table."
  value       = module.quiz.quiz_sessions_table_arn
}

output "quiz_assignments_table_name" {
  description = "Name of the quiz assignments table."
  value       = module.quiz.quiz_assignments_table_name
}

output "quiz_assignments_table_arn" {
  description = "ARN of the quiz assignments table."
  value       = module.quiz.quiz_assignments_table_arn
}

output "quiz_answer_keys_table_name" {
  description = "Name of the versioned quiz answer keys table."
  value       = module.quiz.quiz_answer_keys_table_name
}

output "quiz_answer_keys_table_arn" {
  description = "ARN of the versioned quiz answer keys table."
  value       = module.quiz.quiz_answer_keys_table_arn
}

output "quiz_answer_key_delivery_dlq_url" {
  description = "URL of the dead-letter queue for failed Azure answer-key deliveries."
  value       = aws_sqs_queue.quiz_answer_key_delivery_dlq.url
}

output "submission_table_name" {
  description = "Name of the submissions table."
  value       = module.submission.submissions_table_name
}

output "submission_table_arn" {
  description = "ARN of the submissions table."
  value       = module.submission.submissions_table_arn
}

output "identity_lambda_function_name" {
  description = "Name of the active identity service Lambda function."
  value       = module.identity_lambda.function_name
}

output "identity_lambda_function_arn" {
  description = "ARN of the active identity service Lambda function."
  value       = module.identity_lambda.function_arn
}

output "container_lambda_function_names" {
  description = "Names of the Lambda container functions, keyed by service."
  value = {
    identity   = module.identity_lambda.function_name
    question   = module.question_lambda.function_name
    quiz       = module.quiz_lambda.function_name
    submission = module.submission_lambda.function_name
  }
}

output "container_image_repository_urls" {
  description = "ECR image repository URLs keyed by service."
  value       = { for service, repository in aws_ecr_repository.services : service => repository.repository_url }
}

output "container_image_push_policy_arn" {
  description = "Least-privilege IAM policy ARN for pushing service images to ECR."
  value       = aws_iam_policy.container_image_push.arn
}

output "api_endpoint" {
  description = "Invoke URL for the common public API Gateway."
  value       = aws_apigatewayv2_api.common.api_endpoint
}

output "ui_bucket_name" {
  description = "Private S3 bucket containing the built UI assets."
  value       = aws_s3_bucket.ui.id
}

output "ui_cloudfront_distribution_id" {
  description = "CloudFront distribution ID serving the UI."
  value       = aws_cloudfront_distribution.ui.id
}

output "ui_url" {
  description = "HTTPS URL for the hosted UI."
  value       = "https://${aws_cloudfront_distribution.ui.domain_name}"
}

output "question_lambda_function_name" {
  description = "Name of the active question service Lambda function."
  value       = module.question_lambda.function_name
}

output "question_lambda_function_arn" {
  description = "ARN of the active question service Lambda function."
  value       = module.question_lambda.function_arn
}

output "quiz_lambda_function_name" {
  description = "Name of the active quiz service Lambda function."
  value       = module.quiz_lambda.function_name
}

output "quiz_lambda_function_arn" {
  description = "ARN of the active quiz service Lambda function."
  value       = module.quiz_lambda.function_arn
}

output "submission_lambda_function_name" {
  description = "Name of the active submission service Lambda function."
  value       = module.submission_lambda.function_name
}

output "submission_lambda_function_arn" {
  description = "ARN of the active submission service Lambda function."
  value       = module.submission_lambda.function_arn
}
