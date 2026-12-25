import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createApiConfig, resolveApiEndpoint } from '../src/config.js'

describe('API configuration', () => {
  it('resolves auth routes from defaults when only the deployment base URL is provided', () => {
    const config = createApiConfig({ VITE_API_BASE_URL: ' https://api.example.com/ ' })

    assert.equal(
      resolveApiEndpoint(config, 'authOrganizationSignup'),
      'https://api.example.com/auth/organization-signup',
    )
    assert.equal(resolveApiEndpoint(config, 'authLogin'), 'https://api.example.com/auth/login')
    assert.equal(resolveApiEndpoint(config, 'authRefresh'), 'https://api.example.com/auth/refresh')
    assert.equal(resolveApiEndpoint(config, 'authProfile'), 'https://api.example.com/auth/profile')
    assert.equal(resolveApiEndpoint(config, 'authStudents'), 'https://api.example.com/auth/students')
    assert.equal(resolveApiEndpoint(config, 'authLogout'), 'https://api.example.com/auth/logout')
    assert.equal(resolveApiEndpoint(config, 'authOrganizations'), 'https://api.example.com/auth/organizations')
    assert.equal(
      resolveApiEndpoint(config, 'authOrganizationSettings'),
      'https://api.example.com/auth/organization',
    )
    assert.equal(resolveApiEndpoint(config, 'authOrgAdmins'), 'https://api.example.com/auth/org-admins')
    assert.equal(resolveApiEndpoint(config, 'authPasswordCheck'), 'https://api.example.com/auth/password/check')
    assert.equal(resolveApiEndpoint(config, 'authPasswordReset'), 'https://api.example.com/auth/password/reset')
    assert.equal(resolveApiEndpoint(config, 'questions'), 'https://api.example.com/questions')
    assert.equal(resolveApiEndpoint(config, 'quiz'), 'https://api.example.com/quiz')
    assert.equal(resolveApiEndpoint(config, 'submissions'), 'https://api.example.com/submissions')
  })

  it('supports optional local endpoint overrides', () => {
    const config = createApiConfig({
      VITE_API_BASE_URL: 'https://api.example.com',
      VITE_AUTH_ORGANIZATION_SIGNUP_ENDPOINT: ' /custom/organization-signup ',
    })

    assert.equal(
      resolveApiEndpoint(config, 'authOrganizationSignup'),
      'https://api.example.com/custom/organization-signup',
    )
  })

  it('reports missing base URLs and invalid endpoint paths', () => {
    assert.throws(
      () => resolveApiEndpoint(createApiConfig({}), 'authOrganizationSignup'),
      /VITE_API_BASE_URL is not configured/,
    )
    assert.throws(
      () =>
        resolveApiEndpoint(
          createApiConfig({
            VITE_API_BASE_URL: 'https://api.example.com',
            VITE_AUTH_ORGANIZATION_SIGNUP_ENDPOINT: 'https://other.example.com/organization-signup',
          }),
          'authOrganizationSignup',
        ),
      /VITE_AUTH_ORGANIZATION_SIGNUP_ENDPOINT must be a path/,
    )
  })
})
