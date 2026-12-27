terraform {
  required_version = ">= 1.11.0"

  backend "s3" {
    bucket       = "iq-a-state-bucket"
    key          = "iq-a/azure-answer-keys.tfstate"
    region       = "ap-south-1"
    encrypt      = true
    use_lockfile = true
  }

  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 4.0"
    }
  }
}

provider "azurerm" {
  features {}

  resource_provider_registrations = "none"
}
