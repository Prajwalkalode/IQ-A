terraform {
  required_version = ">= 1.11.0"

  backend "s3" {
    bucket       = "iq-a-state-bucket"
    key          = "iq-a/terraform.tfstate"
    region       = "ap-south-1"
    encrypt      = true
    use_lockfile = true
  }

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
    archive = {
      source  = "hashicorp/archive"
      version = "~> 2.7"
    }
  }
}

provider "aws" {
  region = var.aws_region
}

data "aws_caller_identity" "current" {}

data "aws_partition" "current" {}

locals {
  service_lambda_arns = {
    identity   = module.identity_lambda.function_arn
    question   = module.question_lambda.function_arn
    quiz       = module.quiz_lambda.function_arn
    submission = module.submission_lambda.function_arn
  }

  service_route_prefixes = {
    identity   = "/auth"
    question   = "/questions"
    quiz       = "/quiz"
    submission = "/submissions"
  }

  common_api_routes = merge(
    {
      for route in flatten([
        for service, path in local.service_route_prefixes : [
          { route_key = "ANY ${path}", service = service },
          { route_key = "ANY ${path}/{proxy+}", service = service },
        ]
      ]) : route.route_key => route.service
    },
    { "GET /health" = "identity" },
    {
      for service in keys(local.service_lambda_arns) :
      "GET /health/${service}" => service
    },
  )

  service_url_parameter_arns = {
    question = "arn:${data.aws_partition.current.partition}:ssm:${var.aws_region}:${data.aws_caller_identity.current.account_id}:parameter/${var.project_name}/${var.environment}/services/question/url"
    quiz     = "arn:${data.aws_partition.current.partition}:ssm:${var.aws_region}:${data.aws_caller_identity.current.account_id}:parameter/${var.project_name}/${var.environment}/services/quiz/url"
  }
}

data "archive_file" "lambda_placeholder" {
  type        = "zip"
  output_path = "${path.module}/.terraform/lambda-placeholder.zip"

  source {
    content  = file("${path.module}/lambda-placeholder.js")
    filename = "src/handler.js"
  }
}

module "identity" {
  source       = "./modules/identity"
  project_name = var.project_name
  environment  = var.environment
}

module "question" {
  source       = "./modules/question"
  project_name = var.project_name
  environment  = var.environment
}

module "quiz" {
  source       = "./modules/quiz"
  project_name = var.project_name
  environment  = var.environment
}

module "submission" {
  source       = "./modules/submission"
  project_name = var.project_name
  environment  = var.environment
}

module "identity_lambda" {
  source           = "./modules/lambda"
  function_name    = "${var.project_name}-${var.environment}-identity"
  package_path     = data.archive_file.lambda_placeholder.output_path
  source_code_hash = data.archive_file.lambda_placeholder.output_base64sha256
  dynamodb_table_permissions = [
    {
      table_arn = module.identity.users_table_arn
      actions = [
        "dynamodb:GetItem",
        "dynamodb:PutItem",
      ]
    },
    {
      table_arn = module.identity.refresh_tokens_table_arn
      actions = [
        "dynamodb:DeleteItem",
        "dynamodb:GetItem",
        "dynamodb:PutItem",
        "dynamodb:UpdateItem",
      ]
    },
  ]
  environment_variables = {
    USERS_TABLE          = module.identity.users_table_name
    REFRESH_TOKENS_TABLE = module.identity.refresh_tokens_table_name
  }
}

module "question_lambda" {
  source           = "./modules/lambda"
  function_name    = "${var.project_name}-${var.environment}-question"
  package_path     = data.archive_file.lambda_placeholder.output_path
  source_code_hash = data.archive_file.lambda_placeholder.output_base64sha256
  dynamodb_table_arns = [
    module.question.questions_table_arn,
  ]
  dynamodb_actions = [
    "dynamodb:DeleteItem",
    "dynamodb:GetItem",
    "dynamodb:PutItem",
    "dynamodb:Scan",
    "dynamodb:UpdateItem",
  ]
  environment_variables = {
    QUESTIONS_TABLE = module.question.questions_table_name
  }
}

module "quiz_lambda" {
  source           = "./modules/lambda"
  function_name    = "${var.project_name}-${var.environment}-quiz"
  package_path     = data.archive_file.lambda_placeholder.output_path
  source_code_hash = data.archive_file.lambda_placeholder.output_base64sha256
  dynamodb_table_arns = [
    module.quiz.quiz_sessions_table_arn,
    module.quiz.quiz_assignments_table_arn,
  ]
  dynamodb_actions = [
    "dynamodb:DeleteItem",
    "dynamodb:GetItem",
    "dynamodb:PutItem",
    "dynamodb:Query",
    "dynamodb:Scan",
    "dynamodb:UpdateItem",
  ]
  environment_variables = {
    QUIZ_SESSIONS_TABLE            = module.quiz.quiz_sessions_table_name
    QUIZ_ASSIGNMENTS_TABLE         = module.quiz.quiz_assignments_table_name
    QUESTION_SERVICE_URL_PARAMETER = "/${var.project_name}/${var.environment}/services/question/url"
  }
  ssm_parameter_arns = [
    local.service_url_parameter_arns["question"],
  ]
}

module "submission_lambda" {
  source           = "./modules/lambda"
  function_name    = "${var.project_name}-${var.environment}-submission"
  package_path     = data.archive_file.lambda_placeholder.output_path
  source_code_hash = data.archive_file.lambda_placeholder.output_base64sha256
  dynamodb_table_arns = [
    module.submission.submissions_table_arn,
  ]
  dynamodb_actions = [
    "dynamodb:GetItem",
    "dynamodb:PutItem",
    "dynamodb:Query",
  ]
  environment_variables = {
    SUBMISSIONS_TABLE              = module.submission.submissions_table_name
    QUESTION_SERVICE_URL_PARAMETER = "/${var.project_name}/${var.environment}/services/question/url"
    QUIZ_SERVICE_URL_PARAMETER     = "/${var.project_name}/${var.environment}/services/quiz/url"
  }
  ssm_parameter_arns = [
    local.service_url_parameter_arns["question"],
    local.service_url_parameter_arns["quiz"],
  ]
}

resource "aws_apigatewayv2_api" "common" {
  name          = "${var.project_name}-${var.environment}-common-api"
  protocol_type = "HTTP"

  cors_configuration {
    allow_origins = var.cors_allowed_origins
    allow_methods = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]
    allow_headers = ["authorization", "content-type"]
  }
}

resource "aws_apigatewayv2_integration" "common" {
  for_each = local.service_lambda_arns

  api_id                 = aws_apigatewayv2_api.common.id
  integration_type       = "AWS_PROXY"
  integration_uri        = each.value
  integration_method     = "POST"
  payload_format_version = "2.0"
}

resource "aws_apigatewayv2_route" "common" {
  for_each = local.common_api_routes

  api_id    = aws_apigatewayv2_api.common.id
  route_key = each.key
  target    = "integrations/${aws_apigatewayv2_integration.common[each.value].id}"
}

resource "aws_cloudwatch_log_group" "common_api" {
  name              = "/aws/apigateway/${var.project_name}-${var.environment}-common"
  retention_in_days = 14
}

resource "aws_apigatewayv2_stage" "common" {
  api_id      = aws_apigatewayv2_api.common.id
  name        = "$default"
  auto_deploy = true

  access_log_settings {
    destination_arn = aws_cloudwatch_log_group.common_api.arn
    format = jsonencode({
      requestId            = "$context.requestId"
      routeKey             = "$context.routeKey"
      status               = "$context.status"
      integrationError     = "$context.integrationErrorMessage"
      integrationStatus    = "$context.integrationStatus"
      integrationLatencyMs = "$context.integrationLatency"
    })
  }
}

resource "aws_lambda_permission" "common_api" {
  for_each = local.service_lambda_arns

  statement_id  = "${var.project_name}-${var.environment}-common-api-${each.key}"
  action        = "lambda:InvokeFunction"
  function_name = each.value
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.common.execution_arn}/*/*"
}

resource "aws_ssm_parameter" "service_url" {
  for_each = local.service_lambda_arns

  name        = "/${var.project_name}/${var.environment}/services/${each.key}/url"
  description = "Common API Gateway URL used to reach the ${each.key} service."
  type        = "String"
  value       = aws_apigatewayv2_api.common.api_endpoint
}
