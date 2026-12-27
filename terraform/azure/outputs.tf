output "resource_group_name" {
  description = "Existing resource group containing the answer-key storage account."
  value       = data.azurerm_resource_group.answer_keys.name
}

output "storage_account_name" {
  description = "Storage account containing encrypted quiz answer keys."
  value       = azurerm_storage_account.answer_keys.name
}

output "container_name" {
  description = "Private Blob container for encrypted quiz answer keys."
  value       = azurerm_storage_container.answer_keys.name
}

output "container_url" {
  description = "HTTPS URL of the private answer-key Blob container."
  value       = azurerm_storage_container.answer_keys.url
}
