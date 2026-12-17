import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  canAccessOrganizationManagement,
  canCreateOrganizations,
  canManageOrganizationAccounts,
  getRoleLabel,
} from '../src/utils/rolePermissions.js'

describe('1.3 role permissions', () => {
  it('labels all organization roles clearly', () => {
    assert.equal(getRoleLabel('admin'), 'Admin')
    assert.equal(getRoleLabel('org_admin'), 'Organization Admin')
    assert.equal(getRoleLabel('org_manager'), 'Organization Manager')
    assert.equal(getRoleLabel('teacher'), 'Teacher')
    assert.equal(getRoleLabel('student'), 'Student')
  })

  it('limits organization and account setup to the expected roles', () => {
    assert.equal(canCreateOrganizations('admin'), true)
    assert.equal(canCreateOrganizations('org_admin'), false)
    assert.equal(canAccessOrganizationManagement('org_manager'), true)
    assert.equal(canManageOrganizationAccounts('org_admin'), true)
    assert.equal(canManageOrganizationAccounts('org_manager'), true)
    assert.equal(canManageOrganizationAccounts('teacher'), false)
  })
})
