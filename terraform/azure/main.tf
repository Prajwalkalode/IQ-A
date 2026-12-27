data "azurerm_client_config" "current" {}

locals {
  storage_name_prefix = substr(
    replace(lower("${var.project_name}${var.environment}"), "/[^0-9a-z]/", ""),
    0,
    15,
  )
  storage_name_suffix  = substr(sha256(data.azurerm_client_config.current.subscription_id), 0, 8)
  storage_account_name = "${local.storage_name_prefix}${local.storage_name_suffix}"
}

resource "azurerm_resource_group" "answer_keys" {
  name     = "${var.project_name}-${var.environment}-answer-keys"
  location = var.location
}

resource "azurerm_storage_account" "answer_keys" {
  name                            = local.storage_account_name
  resource_group_name             = azurerm_resource_group.answer_keys.name
  location                        = azurerm_resource_group.answer_keys.location
  account_tier                    = "Standard"
  account_replication_type        = "LRS"
  https_traffic_only_enabled      = true
  min_tls_version                 = "TLS1_2"
  allow_nested_items_to_be_public = false
  shared_access_key_enabled       = true

  tags = {
    Project     = var.project_name
    Environment = var.environment
    Purpose     = "encrypted-quiz-answer-keys"
  }
}

resource "azurerm_storage_container" "answer_keys" {
  name                  = "answer-keys"
  storage_account_id    = azurerm_storage_account.answer_keys.id
  container_access_type = "private"
}
