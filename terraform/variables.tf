variable "project_name" {
  description = "Name prefix used for DynamoDB tables."
  type        = string
  default     = "quiz-app"
}

variable "environment" {
  description = "Deployment environment used in DynamoDB table names."
  type        = string
  default     = "dev"
}

variable "aws_region" {
  description = "AWS region in which to create the DynamoDB tables."
  type        = string
  default     = "ap-south-1"
}

variable "cors_allowed_origins" {
  description = "Browser origins permitted to call the common API."
  type        = list(string)
  default     = ["http://localhost:5173", "http://127.0.0.1:5173"]

  validation {
    condition     = length(var.cors_allowed_origins) > 0 && alltrue([for origin in var.cors_allowed_origins : length(trimspace(origin)) > 0])
    error_message = "cors_allowed_origins must contain at least one non-empty origin."
  }
}

variable "ui_distribution_enabled" {
  description = "Whether the CloudFront distribution serving the UI is enabled."
  type        = bool
  default     = true
}
