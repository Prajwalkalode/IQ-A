variable "project_name" {
  description = "Project prefix used for Azure resource names."
  type        = string
  default     = "quiz-app"
}

variable "environment" {
  description = "Environment suffix used for Azure resource names."
  type        = string
  default     = "dev"
}

variable "location" {
  description = "Azure region for the answer-key storage account."
  type        = string
  default     = "centralindia"
}
