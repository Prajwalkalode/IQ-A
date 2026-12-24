variable "project_name" {
  description = "Name prefix used for project resources."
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

variable "container_image_tag" {
  description = "Unique immutable image tag to deploy for all Lambda container functions."
  type        = string

  validation {
    condition     = can(regex("^sha-[0-9a-f]{40}-[1-9][0-9]*-[1-9][0-9]*$", var.container_image_tag))
    error_message = "container_image_tag must use the sha-<40-character commit>-<run number>-<run attempt> format."
  }
}

variable "use_container_images" {
  description = "Route the common API to Lambda container functions instead of legacy ZIP functions."
  type        = bool
  default     = true
}

variable "create_container_functions" {
  description = "Create the Lambda container functions. Disable only when rolling back to ZIP Lambdas."
  type        = bool
  default     = true

  validation {
    condition     = var.create_container_functions || !var.use_container_images
    error_message = "Container Lambda functions must exist when use_container_images is true."
  }
}
