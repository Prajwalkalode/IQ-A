import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  filterOrganizations,
  getOrganizationPage,
  getOrganizationPageCount,
} from '../src/utils/organizations.js'

const organizations = Array.from({ length: 12 }, (_, index) => ({
  name: `Academy ${index + 1}`,
  organizationId: `academy-${index + 1}`,
}))

describe('organization search and pagination', () => {
  it('searches names and IDs without case sensitivity or surrounding whitespace', () => {
    assert.deepEqual(filterOrganizations(organizations, '  ACADEMY 2 '), [
      organizations[1],
    ])
    assert.deepEqual(filterOrganizations(organizations, 'ACADEMY-12'), [
      organizations[11],
    ])
    assert.deepEqual(filterOrganizations(organizations, 'missing'), [])
  })

  it('returns only the requested page and reports the number of pages', () => {
    assert.deepEqual(getOrganizationPage(organizations, 0, 5), organizations.slice(0, 5))
    assert.deepEqual(getOrganizationPage(organizations, 1, 5), organizations.slice(5, 10))
    assert.deepEqual(getOrganizationPage(organizations, 2, 5), organizations.slice(10))
    assert.equal(getOrganizationPageCount(organizations, 5), 3)
  })
})
