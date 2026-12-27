variable "function_name" {
  description = "Name of the Lambda function."
  type        = string
}

variable "aws_region" {
  description = "AWS region used to scope SSM-mediated KMS decryption."
  type        = string
}

variable "description" {
  description = "Description displayed for the Lambda function."
  type        = string
}

variable "container_image_uri" {
  description = "Immutable ECR image URI used by the Lambda container function."
  type        = string
}

variable "environment_variables" {
  description = "Non-secret environment variables for the function."
  type        = map(string)
  default     = {}
}

variable "dynamodb_table_arns" {
  description = "DynamoDB tables the function may access."
  type        = list(string)
  default     = []
}

variable "dynamodb_actions" {
  description = "DynamoDB actions the function may use on its tables."
  type        = list(string)
  default     = []
}

variable "dynamodb_table_permissions" {
  description = "Optional per-table DynamoDB permissions, used instead of shared actions."
  type = list(object({
    table_arn = string
    actions   = list(string)
  }))
  default = []
}

variable "ssm_parameter_arns" {
  description = "SSM parameters the function may read and decrypt."
  type        = list(string)
  default     = []
}

variable "dynamodb_stream_arns" {
  description = "DynamoDB Streams the function may consume."
  type        = list(string)
  default     = []
}

variable "sqs_queue_arns" {
  description = "SQS queues the function may send and receive messages from."
  type        = list(string)
  default     = []
}

variable "sqs_destination_queue_arns" {
  description = "SQS destination queues the function may send failure records to."
  type        = list(string)
  default     = []
}
