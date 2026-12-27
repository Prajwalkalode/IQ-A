resource "aws_iam_role" "execution" {
  name = "${var.function_name}-execution"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Action = "sts:AssumeRole"
      Principal = {
        Service = "lambda.amazonaws.com"
      }
    }]
  })
}

resource "aws_iam_role_policy_attachment" "basic_execution" {
  role       = aws_iam_role.execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_iam_role_policy" "dynamodb" {
  name = "${var.function_name}-dynamodb"
  role = aws_iam_role.execution.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = length(var.dynamodb_table_permissions) > 0 ? [
      for permission in var.dynamodb_table_permissions : {
        Effect   = "Allow"
        Action   = permission.actions
        Resource = [permission.table_arn, "${permission.table_arn}/index/*"]
      }
      ] : [{
        Effect = "Allow"
        Action = var.dynamodb_actions
        Resource = concat(
          var.dynamodb_table_arns,
          [for table_arn in var.dynamodb_table_arns : "${table_arn}/index/*"],
        )
    }]
  })
}

resource "aws_iam_role_policy" "ssm" {
  count = length(var.ssm_parameter_arns) > 0 ? 1 : 0

  name = "${var.function_name}-ssm"
  role = aws_iam_role.execution.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["ssm:GetParameter"]
        Resource = var.ssm_parameter_arns
      },
      {
        Effect   = "Allow"
        Action   = ["kms:Decrypt"]
        Resource = "*"
        Condition = {
          StringEquals = {
            "kms:ViaService"                      = "ssm.${var.aws_region}.amazonaws.com"
            "kms:EncryptionContext:PARAMETER_ARN" = var.ssm_parameter_arns
          }
        }
      }
    ]
  })
}

resource "aws_iam_role_policy" "dynamodb_stream" {
  count = length(var.dynamodb_stream_arns) > 0 ? 1 : 0

  name = "${var.function_name}-dynamodb-stream"
  role = aws_iam_role.execution.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Action = [
        "dynamodb:DescribeStream",
        "dynamodb:GetRecords",
        "dynamodb:GetShardIterator",
        "dynamodb:ListStreams",
      ]
      Resource = var.dynamodb_stream_arns
    }]
  })
}

resource "aws_iam_role_policy" "sqs" {
  count = length(var.sqs_queue_arns) > 0 || length(var.sqs_destination_queue_arns) > 0 ? 1 : 0

  name = "${var.function_name}-sqs"
  role = aws_iam_role.execution.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = concat(
      length(var.sqs_queue_arns) > 0 ? [{
        Effect = "Allow"
        Action = [
          "sqs:ChangeMessageVisibility",
          "sqs:DeleteMessage",
          "sqs:GetQueueAttributes",
          "sqs:ReceiveMessage",
          "sqs:SendMessage",
        ]
        Resource = var.sqs_queue_arns
      }] : [],
      length(var.sqs_destination_queue_arns) > 0 ? [{
        Effect   = "Allow"
        Action   = ["sqs:SendMessage"]
        Resource = var.sqs_destination_queue_arns
      }] : [],
    )
  })
}

moved {
  from = aws_lambda_function.container
  to   = aws_lambda_function.container[0]
}

resource "aws_lambda_function" "container" {
  count = 1

  function_name = "${var.function_name}-container"
  description   = var.description
  role          = aws_iam_role.execution.arn
  package_type  = "Image"
  image_uri     = var.container_image_uri
  architectures = ["x86_64"]
  timeout       = 30
  memory_size   = 256

  environment {
    variables = var.environment_variables
  }

  depends_on = [
    aws_iam_role_policy_attachment.basic_execution,
    aws_iam_role_policy.dynamodb,
    aws_iam_role_policy.ssm,
    aws_iam_role_policy.dynamodb_stream,
    aws_iam_role_policy.sqs,
  ]

  lifecycle {
    ignore_changes = [
      image_uri,
      environment[0].variables["JWT_SECRET"],
      environment[0].variables["INTERNAL_API_KEY"],
    ]
  }
}
