import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { apiConfig } from '../src/config.js'
import {
  checkOrganizationAccountEmail,
  checkRegisteredEmail,
  changeOwnPassword,
  authenticateUser,
  createOrganization,
  createOrganizationAdmin,
  createOrganizationGroup,
  deleteOrganization,
  deleteOrganizationAccount,
  deleteOrganizationGroup,
  getOrganizationGroup,
  getOrganizationSettings,
  listOrganizationGroups,
  listOrganizationAccounts,
  listOrganizationAdmins,
  listOrganizations,
  listStudents,
  registerAndAuthenticateOrganization,
  resetUserPassword,
  updateOrganization,
  updateOrganizationAccount,
  renameOrganizationGroup,
  updateOrganizationSettings,
  updateOrganizationGroupMembers,
} from '../src/api/identityApi.js'
import { UserFacingError } from '../src/api/userFacingErrors.js'

function createResponse(status, body) {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  }
}

async function withMockedApi(mockFetch, run) {
  const originalFetch = globalThis.fetch
  const originalBaseUrl = apiConfig.apiBaseUrl
  globalThis.fetch = mockFetch
  apiConfig.apiBaseUrl = 'https://api.example.com'

  try {
    return await run()
  } finally {
    globalThis.fetch = originalFetch
    apiConfig.apiBaseUrl = originalBaseUrl
  }
}

describe('identity API', () => {
  it('creates, lists, and updates organization student groups', async () => {
    const calls = []
    const summary = {
      groupId: 'group-1',
      organizationId: 'nims',
      name: 'Class 8A',
      createdBy: 'teacher@nims.com',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      memberCount: 1,
    }
    await withMockedApi(async (url, options) => {
      const { pathname } = new URL(url)
      calls.push({ pathname, options })
      if (options.method === 'GET' && pathname.endsWith('/group-1')) {
        return createResponse(200, {
          group: {
            ...summary,
            members: [{ email: 'student@nims.com', name: 'Student' }],
          },
        })
      }
      if (options.method === 'GET') return createResponse(200, { groups: [summary] })
      if (options.method === 'POST') return createResponse(201, { group: summary })
      if (options.method === 'DELETE') return createResponse(200, { message: 'Group deleted' })
      return createResponse(200, { group: summary })
    }, async () => {
      assert.deepEqual(await listOrganizationGroups('staff-token'), [summary])
      assert.deepEqual(
        await getOrganizationGroup('staff-token', 'group-1'),
        { ...summary, members: [{ email: 'student@nims.com', name: 'Student' }] },
      )
      assert.equal((await createOrganizationGroup('staff-token', 'Class 8A')).groupId, 'group-1')
      await renameOrganizationGroup('staff-token', 'group-1', 'Class 8B')
      await updateOrganizationGroupMembers('staff-token', 'group-1', {
        addEmails: ['student@nims.com'],
        removeEmails: [],
      })
      await deleteOrganizationGroup('staff-token', 'group-1')
    })

    assert.deepEqual(calls.map(({ pathname }) => pathname), [
      '/auth/groups',
      '/auth/groups/group-1',
      '/auth/groups',
      '/auth/groups/group-1',
      '/auth/groups/group-1/members',
      '/auth/groups/group-1',
    ])
    assert.deepEqual(JSON.parse(calls[3].options.body), { name: 'Class 8B' })
    assert.deepEqual(JSON.parse(calls[4].options.body), {
      addEmails: ['student@nims.com'],
      removeEmails: [],
    })
    assert.equal(calls.every(({ options }) => options.headers.Authorization === 'Bearer staff-token'), true)
  })

  it('creates an organization and first admin, signs in, and loads the profile', async () => {
    const calls = []
    const responses = {
      '/auth/organization-signup': createResponse(201, {
        message: 'Organization signup successful',
      }),
      '/auth/login': createResponse(200, {
        token: 'access-token',
        refreshToken: 'refresh-token',
        expiresIn: 3600,
      }),
      '/auth/profile': createResponse(200, {
        name: 'Organization Admin',
        email: 'admin@example.edu',
        role: 'org_admin',
        mustChangePassword: false,
      }),
    }

    const user = await withMockedApi(async (url, options) => {
      const path = new URL(url).pathname
      calls.push({ path, options })
      return responses[path]
    }, () =>
      registerAndAuthenticateOrganization({
        organizationId: 'sample-school',
        organizationName: 'Sample School',
        emailDomain: '@Example.edu',
        adminName: 'Organization Admin',
        emailLocalPart: 'Admin',
        password: 'a-strong-password',
      }),
    )

    assert.deepEqual(
      calls.map(({ path }) => path),
      ['/auth/organization-signup', '/auth/login', '/auth/profile'],
    )
    assert.deepEqual(JSON.parse(calls[0].options.body), {
      organizationId: 'sample-school',
      organizationName: 'Sample School',
      emailDomain: 'example.edu',
      adminName: 'Organization Admin',
      emailLocalPart: 'Admin',
      password: 'a-strong-password',
    })
    assert.equal(user.profile.role, 'org_admin')
    assert.equal(user.session.refreshToken, 'refresh-token')
  })

  it('preserves the first-login password-change requirement from the profile', async () => {
    const user = await withMockedApi(async (url) => {
      const path = new URL(url).pathname
      if (path === '/auth/login') {
        return createResponse(200, {
          token: 'temporary-access-token',
          refreshToken: 'refresh-token',
          expiresIn: 3600,
        })
      }
      if (path === '/auth/profile') {
        return createResponse(200, {
          name: 'Student',
          email: 'student@example.edu',
          role: 'student',
          mustChangePassword: true,
        })
      }
      throw new Error(`Unexpected API request: ${path}`)
    }, () => authenticateUser({
      email: 'student@example.edu',
      password: 'Temporary123',
    }))

    assert.equal(user.profile.mustChangePassword, true)
  })

  it('does not expose server error details to the UI', async () => {
    await withMockedApi(
      async () =>
        createResponse(500, {
          error: 'Internal server error: sensitive infrastructure detail',
        }),
      async () => {
        await assert.rejects(
          registerAndAuthenticateOrganization({
            organizationId: 'sample-school',
            organizationName: 'Sample School',
            emailDomain: 'example.edu',
            adminName: 'Organization Admin',
            emailLocalPart: 'admin',
            password: 'a-strong-password',
          }),
          (error) => {
            assert.ok(error instanceof UserFacingError)
            assert.equal(
              error.message,
              "We couldn't create your account right now. Please try again.",
            )
            assert.equal(error.message.includes('sensitive infrastructure detail'), false)
            return true
          },
        )
      },
    )
  })

  it('does not expose missing endpoint configuration to the UI', async () => {
    const originalBaseUrl = apiConfig.apiBaseUrl
    const originalFetch = globalThis.fetch
    apiConfig.apiBaseUrl = ''
    globalThis.fetch = async () => {
      throw new Error('The request should not be sent without a base URL.')
    }

    try {
      await assert.rejects(
        registerAndAuthenticateOrganization({
          organizationId: 'sample-school',
          organizationName: 'Sample School',
          emailDomain: 'example.edu',
          adminName: 'Organization Admin',
          emailLocalPart: 'admin',
          password: 'a-strong-password',
        }),
        (error) => {
          assert.ok(error instanceof UserFacingError)
          assert.equal(error.message.includes('VITE_'), false)
          assert.equal(error.message, "We couldn't create your account right now. Please try again.")
          return true
        },
      )
    } finally {
      apiConfig.apiBaseUrl = originalBaseUrl
      globalThis.fetch = originalFetch
    }
  })

  it('loads the student roster with the authenticated teacher session', async () => {
    await withMockedApi(async (url, options) => {
      assert.equal(new URL(url).pathname, '/auth/students')
      assert.equal(options.headers.Authorization, 'Bearer teacher-token')
      return createResponse(200, {
        students: [{ name: 'Student Example', email: 'student@example.com' }],
      })
    }, async () => {
      assert.deepEqual(await listStudents('teacher-token'), [
        { name: 'Student Example', email: 'student@example.com' },
      ])
    })
  })

  it('does not surface API details when loading the roster fails', async () => {
    await withMockedApi(
      async () => createResponse(500, { error: 'database details' }),
      async () => {
        await assert.rejects(listStudents('teacher-token'), (error) => {
          assert.ok(error instanceof UserFacingError)
          assert.equal(error.message, "We couldn't load the student list right now. Please try again.")
          return true
        })
      },
    )
  })

  it('checks and resets a password through the temporary flow', async () => {
    await withMockedApi(async (url, options) => {
      assert.equal(new URL(url).pathname, '/auth/password/check')
      assert.equal(JSON.parse(options.body).email, 'student@example.com')
      return createResponse(200, { exists: true })
    }, async () => {
      assert.equal(
        await checkRegisteredEmail('student@example.com'),
        true,
      )
    })

    await withMockedApi(async (url, options) => {
      assert.equal(new URL(url).pathname, '/auth/password/reset')
      assert.deepEqual(JSON.parse(options.body), {
        email: 'student@example.com',
        password: 'NewPassword123',
      })
      return createResponse(200, { message: 'Password updated' })
    }, async () => {
      assert.deepEqual(
        await resetUserPassword('student@example.com', 'NewPassword123'),
        { message: 'Password updated' },
      )
    })
  })

  it('changes the authenticated user password and validates the replacement token', async () => {
    await withMockedApi(async (url, options) => {
      assert.equal(new URL(url).pathname, '/auth/password/change')
      assert.equal(options.method, 'POST')
      assert.equal(options.headers.Authorization, 'Bearer current-token')
      assert.deepEqual(JSON.parse(options.body), {
        currentPassword: 'Temporary123',
        newPassword: 'Permanent123',
      })
      return createResponse(200, {
        token: 'updated-token',
        mustChangePassword: false,
      })
    }, async () => {
      assert.deepEqual(
        await changeOwnPassword('current-token', 'Temporary123', 'Permanent123'),
        { token: 'updated-token', mustChangePassword: false },
      )
    })
  })

  it('creates, lists, updates, and deletes product-admin organizations', async () => {
    await withMockedApi(async (url, options) => {
      assert.equal(new URL(url).pathname, '/auth/organizations')
      assert.equal(options.method, 'POST')
      assert.equal(options.headers.Authorization, 'Bearer admin-token')
      assert.deepEqual(JSON.parse(options.body), {
        organizationId: 'org-one',
        name: 'Organization One',
        status: 'active',
      })
      return createResponse(201, {
        organizationId: 'org-one',
        name: 'Organization One',
        status: 'active',
        createdAt: '2026-12-15T00:00:00.000Z',
        updatedAt: '2026-12-15T00:00:00.000Z',
      })
    }, async () => {
      assert.equal(
        (await createOrganization('admin-token', {
          organizationId: 'org-one',
          name: 'Organization One',
          status: 'active',
        })).organizationId,
        'org-one',
      )
    })

    await withMockedApi(async (url, options) => {
      assert.equal(new URL(url).pathname, '/auth/organizations')
      assert.equal(options.headers.Authorization, 'Bearer admin-token')
      return createResponse(200, [{
        organizationId: 'org-one',
        name: 'Organization One',
        status: 'active',
        createdAt: '2026-12-15T00:00:00.000Z',
        updatedAt: '2026-12-15T00:00:00.000Z',
      }])
    }, async () => {
      assert.equal((await listOrganizations('admin-token')).length, 1)
    })

    await withMockedApi(async (url, options) => {
      assert.equal(new URL(url).pathname, '/auth/organizations/org-one')
      assert.equal(options.method, 'PATCH')
      return createResponse(200, {
        organizationId: 'org-one',
        name: 'Updated Organization',
        status: 'inactive',
        createdAt: '2026-12-15T00:00:00.000Z',
        updatedAt: '2026-12-15T00:00:00.000Z',
      })
    }, async () => {
      assert.equal(
        (await updateOrganization('admin-token', 'org-one', {
          name: 'Updated Organization',
          status: 'inactive',
        })).status,
        'inactive',
      )
    })

    await withMockedApi(async (url, options) => {
      assert.equal(new URL(url).pathname, '/auth/organizations/org-one')
      assert.equal(options.method, 'DELETE')
      return createResponse(200, { message: 'Organization deleted' })
    }, async () => {
      assert.deepEqual(
        await deleteOrganization('admin-token', 'org-one'),
        { message: 'Organization deleted' },
      )
    })
  })

  it('loads and updates the current organization settings', async () => {
    const organization = {
      organizationId: 'org-one',
      name: 'Organization One',
      emailDomain: 'example.edu',
      status: 'active',
      createdAt: '2026-12-17T00:00:00.000Z',
      updatedAt: '2026-12-17T00:00:00.000Z',
    }

    await withMockedApi(async (url, options) => {
      assert.equal(new URL(url).pathname, '/auth/organization')
      assert.equal(options.headers.Authorization, 'Bearer org-admin-token')
      return createResponse(200, organization)
    }, async () => {
      assert.deepEqual(await getOrganizationSettings('org-admin-token'), organization)
    })

    await withMockedApi(async (url, options) => {
      assert.equal(new URL(url).pathname, '/auth/organization')
      assert.equal(options.method, 'PATCH')
      assert.deepEqual(JSON.parse(options.body), { name: 'Updated Organization' })
      return createResponse(200, { ...organization, name: 'Updated Organization' })
    }, async () => {
      assert.equal(
        (await updateOrganizationSettings('org-admin-token', {
          name: 'Updated Organization',
        })).name,
        'Updated Organization',
      )
    })
  })

  it('manages organization admins for a selected organization', async () => {
    await withMockedApi(async (url, options) => {
      assert.equal(new URL(url).pathname, '/auth/organizations/org-one/org-admins')
      assert.equal(options.headers.Authorization, 'Bearer admin-token')
      return createResponse(200, {
        orgAdmins: [{
          email: 'org-admin@example.com',
          name: 'Organization Admin',
          organizationId: 'org-one',
        }],
      })
    }, async () => {
      assert.equal(
        (await listOrganizationAdmins('admin-token', 'org-one')).length,
        1,
      )
    })

    await withMockedApi(async (url, options) => {
      assert.equal(new URL(url).pathname, '/auth/org-admins')
      assert.equal(options.method, 'POST')
      return createResponse(201, { message: 'Organization admin created' })
    }, async () => {
      assert.deepEqual(
        await createOrganizationAdmin('admin-token', {
          email: 'org-admin@example.com',
          password: 'Pass12345',
          name: 'Organization Admin',
          organizationId: 'org-one',
        }),
        { message: 'Organization admin created' },
      )
    })
  })

  it('lists, updates, and deletes tenant-scoped organization accounts', async () => {
      await withMockedApi(async (url, options) => {
        assert.equal(new URL(url).pathname, '/auth/organization/accounts/teacher')
        assert.equal(options.headers.Authorization, 'Bearer org-admin-token')
        return createResponse(200, {
          accounts: [{
            email: 'teacher@nims.com',
            name: 'Teacher',
            role: 'teacher',
            gender: 'female',
            organizationId: 'nims',
          }],
        })
      }, async () => {
        assert.equal(
          (await listOrganizationAccounts('org-admin-token', 'teacher'))[0].email,
          'teacher@nims.com',
        )
      })

      await withMockedApi(async (url, options) => {
        assert.equal(
          new URL(url).pathname,
          '/auth/organization/accounts/teacher/teacher%40nims.com',
        )
        assert.equal(options.method, 'PATCH')
        assert.deepEqual(JSON.parse(options.body), { name: 'Updated Teacher' })
        return createResponse(200, {
          email: 'teacher@nims.com',
          name: 'Updated Teacher',
          role: 'teacher',
          organizationId: 'nims',
        })
      }, async () => {
        assert.equal(
          (await updateOrganizationAccount(
            'org-admin-token',
            'teacher',
            'teacher@nims.com',
            { name: 'Updated Teacher' },
          )).name,
          'Updated Teacher',
        )
      })

      await withMockedApi(async (url, options) => {
        assert.equal(
          new URL(url).pathname,
          '/auth/organization/accounts/student/student%40nims.com',
        )
        assert.equal(options.method, 'DELETE')
        return createResponse(200, { message: 'Organization account deleted' })
      }, async () => {
        assert.deepEqual(
          await deleteOrganizationAccount('org-admin-token', 'student', 'student@nims.com'),
          { message: 'Organization account deleted' },
        )
      })
  })

  it('checks organization account email availability with the scoped identity API', async () => {
    await withMockedApi(async (url, options) => {
      const requestUrl = new URL(url)
      assert.equal(
        requestUrl.pathname,
        '/auth/organization/accounts/teacher/email-availability',
      )
      assert.equal(requestUrl.searchParams.get('email'), 'new.teacher+nims@example.edu')
      assert.equal(options.method || 'GET', 'GET')
      assert.equal(options.headers.Authorization, 'Bearer org-admin-token')
      return createResponse(200, { available: true })
    }, async () => {
      assert.equal(
        await checkOrganizationAccountEmail(
          'org-admin-token',
          'teacher',
          'new.teacher+nims@example.edu',
        ),
        true,
      )
    })
  })
})
