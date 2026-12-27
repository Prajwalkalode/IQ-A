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
    # Keep until Terraform state no longer tracks the removed ZIP-package data source.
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
  service_names = toset(["identity", "question", "quiz", "submission"])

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
    identity = "arn:${data.aws_partition.current.partition}:ssm:${var.aws_region}:${data.aws_caller_identity.current.account_id}:parameter/${var.project_name}/${var.environment}/services/identity/url"
    question = "arn:${data.aws_partition.current.partition}:ssm:${var.aws_region}:${data.aws_caller_identity.current.account_id}:parameter/${var.project_name}/${var.environment}/services/question/url"
    quiz     = "arn:${data.aws_partition.current.partition}:ssm:${var.aws_region}:${data.aws_caller_identity.current.account_id}:parameter/${var.project_name}/${var.environment}/services/quiz/url"
  }

  answer_key_parameter_arns = {
    signing_private_key = "arn:${data.aws_partition.current.partition}:ssm:${var.aws_region}:${data.aws_caller_identity.current.account_id}:parameter/${var.project_name}/${var.environment}/integrations/answer-key/signing-private-key"
    signing_passphrase  = "arn:${data.aws_partition.current.partition}:ssm:${var.aws_region}:${data.aws_caller_identity.current.account_id}:parameter/${var.project_name}/${var.environment}/integrations/answer-key/signing-passphrase"
    azure_public_key    = "arn:${data.aws_partition.current.partition}:ssm:${var.aws_region}:${data.aws_caller_identity.current.account_id}:parameter/${var.project_name}/${var.environment}/integrations/answer-key/azure-encryption-public-key"
    azure_blob_sas      = "arn:${data.aws_partition.current.partition}:ssm:${var.aws_region}:${data.aws_caller_identity.current.account_id}:parameter/${var.project_name}/${var.environment}/integrations/answer-key/azure-blob-container-sas-url"
  }

  api_cors_allowed_origins = distinct(concat(
    var.cors_allowed_origins,
    ["https://${aws_cloudfront_distribution.ui.domain_name}"],
  ))
}

resource "aws_ecr_repository" "services" {
  for_each = local.service_names

  name                 = "${lower(var.project_name)}-${lower(var.environment)}-${each.key}"
  image_tag_mutability = "IMMUTABLE"
  force_delete         = true

  image_scanning_configuration {
    scan_on_push = true
  }

  encryption_configuration {
    encryption_type = "AES256"
  }

  tags = {
    Project     = var.project_name
    Environment = var.environment
    Service     = each.key
  }
}

resource "aws_ecr_repository_policy" "services" {
  for_each = aws_ecr_repository.services

  repository = each.value.name
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "AllowLambdaImagePull"
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
      Action    = ["ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer"]
      Condition = {
        StringEquals = {
          "aws:SourceAccount" = data.aws_caller_identity.current.account_id
        }
        ArnLike = {
          "aws:SourceArn" = "arn:${data.aws_partition.current.partition}:lambda:${var.aws_region}:${data.aws_caller_identity.current.account_id}:function:${var.project_name}-${var.environment}-*-container"
        }
      }
    }]
  })
}

resource "aws_ecr_lifecycle_policy" "services" {
  for_each = aws_ecr_repository.services

  repository = each.value.name
  policy = jsonencode({
    rules = [{
      rulePriority = 1
      description  = "Retain the most recent 30 immutable deployment images."
      selection = {
        tagStatus     = "tagged"
        tagPrefixList = ["sha-"]
        countType     = "imageCountMoreThan"
        countNumber   = 30
      }
      action = { type = "expire" }
    }]
  })
}

data "aws_iam_policy_document" "container_image_push" {
  statement {
    sid       = "EcrAuthorization"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }

  statement {
    sid = "PushServiceImages"
    actions = [
      "ecr:BatchCheckLayerAvailability",
      "ecr:CompleteLayerUpload",
      "ecr:InitiateLayerUpload",
      "ecr:PutImage",
      "ecr:UploadLayerPart",
    ]
    resources = [for repository in aws_ecr_repository.services : repository.arn]
  }
}

resource "aws_iam_policy" "container_image_push" {
  name        = "${var.project_name}-${var.environment}-container-image-push"
  description = "Allows publishing immutable service images to the four IQ-A ECR repositories."
  policy      = data.aws_iam_policy_document.container_image_push.json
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
  source              = "./modules/lambda"
  aws_region          = var.aws_region
  function_name       = "${var.project_name}-${var.environment}-identity"
  description         = "IQ-A identity service for registration, authentication, profiles, student rosters, and refresh sessions."
  container_image_uri = "${aws_ecr_repository.services["identity"].repository_url}:${var.container_image_tag}"
  depends_on          = [aws_ecr_repository_policy.services]
  dynamodb_table_permissions = [
    {
      table_arn = module.identity.users_table_arn
      actions = [
        "dynamodb:GetItem",
        "dynamodb:PutItem",
        "dynamodb:DeleteItem",
        "dynamodb:Query",
        "dynamodb:UpdateItem",
      ]
    },
    {
      table_arn = module.identity.organizations_table_arn
      actions = [
        "dynamodb:GetItem",
        "dynamodb:PutItem",
        "dynamodb:DeleteItem",
        "dynamodb:UpdateItem",
        "dynamodb:Scan",
      ]
    },
    {
      table_arn = module.identity.organization_groups_table_arn
      actions = [
        "dynamodb:DeleteItem",
        "dynamodb:GetItem",
        "dynamodb:PutItem",
        "dynamodb:Query",
        "dynamodb:UpdateItem",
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
    USERS_TABLE               = module.identity.users_table_name
    REFRESH_TOKENS_TABLE      = module.identity.refresh_tokens_table_name
    ORGANIZATIONS_TABLE       = module.identity.organizations_table_name
    ORGANIZATION_GROUPS_TABLE = module.identity.organization_groups_table_name
  }
}

module "question_lambda" {
  source              = "./modules/lambda"
  aws_region          = var.aws_region
  function_name       = "${var.project_name}-${var.environment}-question"
  description         = "IQ-A question service for creating, retrieving, updating, and deleting quiz questions."
  container_image_uri = "${aws_ecr_repository.services["question"].repository_url}:${var.container_image_tag}"
  depends_on          = [aws_ecr_repository_policy.services]
  dynamodb_table_arns = [
    module.question.questions_table_arn,
  ]
  dynamodb_actions = [
    "dynamodb:DeleteItem",
    "dynamodb:GetItem",
    "dynamodb:PutItem",
    "dynamodb:Scan",
    "dynamodb:TransactWriteItems",
    "dynamodb:UpdateItem",
  ]
  environment_variables = {
    QUESTIONS_TABLE = module.question.questions_table_name
  }
}

module "quiz_lambda" {
  source              = "./modules/lambda"
  aws_region          = var.aws_region
  function_name       = "${var.project_name}-${var.environment}-quiz"
  description         = "IQ-A quiz service for managing quiz sessions and assignments."
  container_image_uri = "${aws_ecr_repository.services["quiz"].repository_url}:${var.container_image_tag}"
  depends_on          = [aws_ecr_repository_policy.services]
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
  dynamodb_stream_arns = [
    module.quiz.quiz_sessions_table_stream_arn,
  ]
  sqs_queue_arns = [
    aws_sqs_queue.quiz_answer_key_delivery.arn,
  ]
  sqs_destination_queue_arns = [
    aws_sqs_queue.quiz_answer_key_delivery_dlq.arn,
  ]
  environment_variables = {
    QUIZ_SESSIONS_TABLE                               = module.quiz.quiz_sessions_table_name
    QUIZ_ASSIGNMENTS_TABLE                            = module.quiz.quiz_assignments_table_name
    ANSWER_KEY_DELIVERY_QUEUE_URL                     = aws_sqs_queue.quiz_answer_key_delivery.url
    IDENTITY_SERVICE_URL_PARAMETER                    = "/${var.project_name}/${var.environment}/services/identity/url"
    QUESTION_SERVICE_URL_PARAMETER                    = "/${var.project_name}/${var.environment}/services/question/url"
    ANSWER_KEY_SIGNING_PRIVATE_KEY_PARAMETER          = "/${var.project_name}/${var.environment}/integrations/answer-key/signing-private-key"
    ANSWER_KEY_SIGNING_PASSPHRASE_PARAMETER           = "/${var.project_name}/${var.environment}/integrations/answer-key/signing-passphrase"
    ANSWER_KEY_AZURE_ENCRYPTION_PUBLIC_KEY_PARAMETER  = "/${var.project_name}/${var.environment}/integrations/answer-key/azure-encryption-public-key"
    ANSWER_KEY_AZURE_BLOB_CONTAINER_SAS_URL_PARAMETER = "/${var.project_name}/${var.environment}/integrations/answer-key/azure-blob-container-sas-url"
  }
  ssm_parameter_arns = [
    local.service_url_parameter_arns["identity"],
    local.service_url_parameter_arns["question"],
    local.answer_key_parameter_arns["signing_private_key"],
    local.answer_key_parameter_arns["signing_passphrase"],
    local.answer_key_parameter_arns["azure_public_key"],
    local.answer_key_parameter_arns["azure_blob_sas"],
  ]
}

resource "aws_sqs_queue" "quiz_answer_key_delivery_dlq" {
  name                      = "${var.project_name}-${var.environment}-quiz-answer-key-delivery-dlq"
  message_retention_seconds = 1209600
  sqs_managed_sse_enabled   = true
}

resource "aws_sqs_queue" "quiz_answer_key_delivery" {
  name                       = "${var.project_name}-${var.environment}-quiz-answer-key-delivery"
  message_retention_seconds  = 345600
  visibility_timeout_seconds = 180
  sqs_managed_sse_enabled    = true
  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.quiz_answer_key_delivery_dlq.arn
    maxReceiveCount     = 5
  })
}

resource "aws_lambda_event_source_mapping" "quiz_answer_key_stream" {
  event_source_arn              = module.quiz.quiz_sessions_table_stream_arn
  function_name                 = module.quiz_lambda.function_name
  starting_position             = "LATEST"
  batch_size                    = 1
  maximum_record_age_in_seconds = 86400
  maximum_retry_attempts        = 10000

  filter_criteria {
    filter {
      pattern = jsonencode({ eventName = ["INSERT", "MODIFY"] })
    }
  }

  destination_config {
    on_failure {
      destination_arn = aws_sqs_queue.quiz_answer_key_delivery_dlq.arn
    }
  }
}

resource "aws_lambda_event_source_mapping" "quiz_answer_key_delivery" {
  event_source_arn = aws_sqs_queue.quiz_answer_key_delivery.arn
  function_name    = module.quiz_lambda.function_name
  batch_size       = 1
}

module "submission_lambda" {
  source              = "./modules/lambda"
  aws_region          = var.aws_region
  function_name       = "${var.project_name}-${var.environment}-submission"
  description         = "IQ-A submission service for recording and retrieving quiz responses."
  container_image_uri = "${aws_ecr_repository.services["submission"].repository_url}:${var.container_image_tag}"
  depends_on          = [aws_ecr_repository_policy.services]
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
    allow_origins = local.api_cors_allowed_origins
    allow_methods = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]
    allow_headers = ["authorization", "content-type"]
  }
}

resource "aws_s3_bucket" "ui" {
  bucket        = "${lower(var.project_name)}-${lower(var.environment)}-ui-${data.aws_caller_identity.current.account_id}"
  force_destroy = true
}

resource "aws_s3_bucket_ownership_controls" "ui" {
  bucket = aws_s3_bucket.ui.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_public_access_block" "ui" {
  bucket                  = aws_s3_bucket.ui.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "ui" {
  bucket = aws_s3_bucket.ui.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_cloudfront_origin_access_control" "ui" {
  name                              = "${var.project_name}-${var.environment}-ui"
  description                       = "Private S3 access for the IQ-A UI distribution."
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_cloudfront_distribution" "ui" {
  enabled             = var.ui_distribution_enabled
  is_ipv6_enabled     = true
  default_root_object = "index.html"
  price_class         = "PriceClass_200"
  wait_for_deployment = true

  origin {
    domain_name              = aws_s3_bucket.ui.bucket_regional_domain_name
    origin_id                = "private-ui-bucket"
    origin_access_control_id = aws_cloudfront_origin_access_control.ui.id
  }

  default_cache_behavior {
    allowed_methods        = ["GET", "HEAD"]
    cached_methods         = ["GET", "HEAD"]
    target_origin_id       = "private-ui-bucket"
    viewer_protocol_policy = "redirect-to-https"
    compress               = true
    cache_policy_id        = "658327ea-f89d-4fab-a63d-7e88639e58f6"
  }

  custom_error_response {
    error_code            = 403
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 0
  }

  custom_error_response {
    error_code            = 404
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 0
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = true
  }
}

data "aws_iam_policy_document" "ui_cloudfront_read" {
  statement {
    sid    = "AllowCloudFrontRead"
    effect = "Allow"

    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }

    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.ui.arn}/*"]

    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.ui.arn]
    }
  }
}

resource "aws_s3_bucket_policy" "ui_cloudfront_read" {
  bucket = aws_s3_bucket.ui.id
  policy = data.aws_iam_policy_document.ui_cloudfront_read.json

  depends_on = [aws_s3_bucket_public_access_block.ui]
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
