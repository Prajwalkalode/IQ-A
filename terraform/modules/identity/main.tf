resource "aws_dynamodb_table" "users" {
  name                        = "${var.project_name}-${var.environment}-users"
  billing_mode                = "PAY_PER_REQUEST"
  hash_key                    = "email"
  deletion_protection_enabled = false

  attribute {
    name = "email"
    type = "S"
  }

  attribute {
    name = "role"
    type = "S"
  }

  global_secondary_index {
    name            = "role-email-index"
    hash_key        = "role"
    range_key       = "email"
    projection_type = "ALL"
  }

  server_side_encryption {
    enabled = true
  }
}

resource "aws_dynamodb_table" "organizations" {
  name                        = "${var.project_name}-${var.environment}-organizations"
  billing_mode                = "PAY_PER_REQUEST"
  hash_key                    = "organizationId"
  deletion_protection_enabled = false

  attribute {
    name = "organizationId"
    type = "S"
  }

  server_side_encryption {
    enabled = true
  }
}

resource "aws_dynamodb_table" "organization_groups" {
  name                        = "${var.project_name}-${var.environment}-organization-groups"
  billing_mode                = "PAY_PER_REQUEST"
  hash_key                    = "organizationId"
  range_key                   = "groupId"
  deletion_protection_enabled = false

  attribute {
    name = "organizationId"
    type = "S"
  }

  attribute {
    name = "groupId"
    type = "S"
  }

  server_side_encryption {
    enabled = true
  }
}

resource "aws_dynamodb_table" "refresh_tokens" {
  name                        = "${var.project_name}-${var.environment}-refresh-tokens"
  billing_mode                = "PAY_PER_REQUEST"
  hash_key                    = "sessionId"
  deletion_protection_enabled = false

  attribute {
    name = "sessionId"
    type = "S"
  }

  ttl {
    attribute_name = "expiresAt"
    enabled        = true
  }

  server_side_encryption {
    enabled = true
  }
}
