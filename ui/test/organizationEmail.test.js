import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  composeOrganizationEmail,
  isValidOrganizationEmailLocalPart,
} from '../src/utils/organizationEmail.js'

describe('organization account email input', () => {
  it('normalizes valid usernames and rejects malformed ones', () => {
    assert.equal(isValidOrganizationEmailLocalPart(' Jane.Doe+Math '), true)
    assert.equal(isValidOrganizationEmailLocalPart('.jane'), false)
    assert.equal(isValidOrganizationEmailLocalPart('jane.'), false)
    assert.equal(isValidOrganizationEmailLocalPart('ja..ne'), false)
    assert.equal(isValidOrganizationEmailLocalPart('jane doe'), false)
    assert.equal(composeOrganizationEmail(' Jane.Doe ', '@Example.edu'), 'jane.doe@example.edu')
  })
})
