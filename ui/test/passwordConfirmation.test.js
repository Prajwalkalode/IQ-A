import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { getPasswordConfirmationStatus } from '../src/utils/passwordConfirmation.js'

describe('first-login password confirmation', () => {
  it('waits until both fields have values', () => {
    assert.equal(getPasswordConfirmationStatus('', ''), 'pending')
    assert.equal(getPasswordConfirmationStatus('Password123', ''), 'pending')
    assert.equal(getPasswordConfirmationStatus('', 'Password123'), 'pending')
  })

  it('distinguishes matching and mismatching values', () => {
    assert.equal(getPasswordConfirmationStatus('Password123', 'Password123'), 'match')
    assert.equal(getPasswordConfirmationStatus('Password123', 'Password124'), 'mismatch')
  })
})
