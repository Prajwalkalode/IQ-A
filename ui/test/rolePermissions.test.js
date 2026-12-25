import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { getRoleLabel } from '../src/utils/rolePermissions.js'

describe('role labels', () => {
  it('labels all organization roles clearly', () => {
    assert.equal(getRoleLabel('admin'), 'Admin')
    assert.equal(getRoleLabel('org_admin'), 'Organization Admin')
    assert.equal(getRoleLabel('org_manager'), 'Organization Manager')
    assert.equal(getRoleLabel('teacher'), 'Teacher')
    assert.equal(getRoleLabel('student'), 'Student')
  })

})
