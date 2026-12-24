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
    Statement = [{
      Effect   = "Allow"
      Action   = ["ssm:GetParameter"]
      Resource = var.ssm_parameter_arns
    }]
  })
}

moved {
  from = aws_lambda_function.container
  to   = aws_lambda_function.container[0]
}

resource "aws_lambda_function" "service" {
  function_name    = var.function_name
  description      = var.description
  role             = aws_iam_role.execution.arn
  runtime          = "nodejs26.x"
  handler          = "src/handler.handler"
  filename         = var.package_path
  source_code_hash = var.source_code_hash
  timeout          = 30
  memory_size      = 256

  environment {
    variables = var.environment_variables
  }

  depends_on = [
    aws_iam_role_policy_attachment.basic_execution,
    aws_iam_role_policy.dynamodb,
    aws_iam_role_policy.ssm,
  ]

  lifecycle {
    ignore_changes = [
      filename,
      source_code_hash,
      environment,
    ]
  }
}

resource "aws_lambda_function" "container" {
  count = var.create_container_function ? 1 : 0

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
  ]

  lifecycle {
    ignore_changes = [
      image_uri,
      environment,
    ]
  }
}
