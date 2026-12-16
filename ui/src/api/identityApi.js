import { apiConfig, resolveApiEndpoint } from '../config.js'
import {
  getHttpErrorMessage,
  getNetworkErrorMessage,
  getUnexpectedResponseMessage,
  UserFacingError,
} from './userFacingErrors.js'

async function requestApi(endpointName, options, operation) {
  try {
    return await fetch(resolveApiEndpoint(apiConfig, endpointName), options)
  } catch {
    throw new UserFacingError(getNetworkErrorMessage(operation))
  }
}

async function readJsonBody(response, operation) {
  if (response.status === 204) {
    return undefined
  }
  try {
    return await response.json()
  } catch {
    throw new UserFacingError(getUnexpectedResponseMessage(operation))
  }
}
function isSignupResponse(value) {
  return (
    typeof value === 'object' &&
    value !== null &&
    'message' in value &&
    typeof value.message === 'string'
  )
}
function isAuthSession(value) {
  return (
    typeof value === 'object' &&
    value !== null &&
    'token' in value &&
    typeof value.token === 'string' &&
    'refreshToken' in value &&
    typeof value.refreshToken === 'string' &&
    'expiresIn' in value &&
    typeof value.expiresIn === 'number' &&
    Number.isFinite(value.expiresIn) &&
    value.expiresIn > 0
  )
}
function isUserProfile(value) {
  return (
    typeof value === 'object' &&
    value !== null &&
    'name' in value &&
    typeof value.name === 'string' &&
    'email' in value &&
    typeof value.email === 'string' &&
    'role' in value &&
    ['admin', 'org_admin', 'org_manager', 'teacher', 'student'].includes(value.role) &&
    (value.emailDomain === undefined || typeof value.emailDomain === 'string')
  )
}
function throwApiError(response, operation) {
  throw new UserFacingError(getHttpErrorMessage(operation, response.status))
}
async function revokeSession(refreshToken) {
  const response = await requestApi(
    'authLogout',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    },
    'logout',
  )
  if (!response.ok) {
    throwApiError(response, 'logout')
  }
}

async function completeAuthentication(session, onRefreshTokenRotated) {
  try {
    onRefreshTokenRotated?.(session.refreshToken)
    const profileResponse = await requestApi(
      'authProfile',
      {
        headers: {
          Authorization: `Bearer ${session.token}`,
        },
      },
      'profile',
    )
    const profileBody = await readJsonBody(profileResponse, 'profile')
    if (!profileResponse.ok) {
      throwApiError(profileResponse, 'profile')
    }
    if (!isUserProfile(profileBody)) {
      throw new UserFacingError(getUnexpectedResponseMessage('profile'))
    }
    return { session, profile: profileBody }
  } catch (error) {
    try {
      await revokeSession(session.refreshToken)
    } catch {
      throw new UserFacingError("We couldn't complete sign-in. Please try again.")
    }
    if (error instanceof UserFacingError) {
      throw error
    }
    throw new UserFacingError("We couldn't complete sign-in. Please try again.")
  }
}

export async function registerStudent(input) {
  const response = await requestApi(
    'authSignup',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(input),
    },
    'signup',
  )
  const responseBody = await readJsonBody(response, 'signup')
  if (!response.ok) {
    throwApiError(response, 'signup')
  }
  if (!isSignupResponse(responseBody)) {
    throw new UserFacingError(getUnexpectedResponseMessage('signup'))
  }
}

export async function registerAndAuthenticateStudent(input) {
  await registerStudent(input)
  try {
    return await authenticateUser({ email: input.email, password: input.password })
  } catch {
    throw new UserFacingError(
      "Your account was created, but we couldn't sign you in. Please sign in to continue.",
      { accountCreated: true },
    )
  }
}

export async function authenticateUser(credentials) {
  const loginResponse = await requestApi(
    'authLogin',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(credentials),
    },
    'login',
  )
  const loginBody = await readJsonBody(loginResponse, 'login')
  if (!loginResponse.ok) {
    throwApiError(loginResponse, 'login')
  }
  if (!isAuthSession(loginBody)) {
    throw new UserFacingError(getUnexpectedResponseMessage('login'))
  }
  return completeAuthentication(loginBody)
}

export async function restoreUser(refreshToken, onRefreshTokenRotated) {
  const response = await requestApi(
    'authRefresh',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refreshToken }),
    },
    'refresh',
  )
  const sessionBody = await readJsonBody(response, 'refresh')
  if (!response.ok) {
    throwApiError(response, 'refresh')
  }
  if (!isAuthSession(sessionBody)) {
    throw new UserFacingError(getUnexpectedResponseMessage('refresh'))
  }
  return completeAuthentication(sessionBody, onRefreshTokenRotated)
}

export async function listStudents(token) {
  const response = await requestApi(
    'authStudents',
    {
      headers: { Authorization: `Bearer ${token}` },
    },
    'studentList',
  )
  const body = await readJsonBody(response, 'studentList')
  if (!response.ok) {
    throwApiError(response, 'studentList')
  }
  if (
    typeof body !== 'object' ||
    body === null ||
    !Array.isArray(body.students) ||
    body.students.some(
      (student) =>
        !student ||
        typeof student.name !== 'string' ||
        typeof student.email !== 'string',
    )
  ) {
    throw new UserFacingError(getUnexpectedResponseMessage('studentList'))
  }
  return body.students
}

export async function logoutUser(refreshToken) {
  await revokeSession(refreshToken)
}

export async function checkRegisteredEmail(email) {
  const response = await requestApi(
    'authPasswordCheck',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    },
    'passwordReset',
  )
  const body = await readJsonBody(response, 'passwordReset')
  if (!response.ok) {
    throwApiError(response, 'passwordReset')
  }
  if (
    typeof body !== 'object' ||
    body === null ||
    typeof body.exists !== 'boolean'
  ) {
    throw new UserFacingError(getUnexpectedResponseMessage('passwordReset'))
  }
  return body.exists
}

export async function resetUserPassword(email, password) {
  const response = await requestApi(
    'authPasswordReset',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    },
    'passwordReset',
  )
  const body = await readJsonBody(response, 'passwordReset')
  if (!response.ok) {
    throwApiError(response, 'passwordReset')
  }
  if (
    typeof body !== 'object' ||
    body === null ||
    body.message !== 'Password updated'
  ) {
    throw new UserFacingError(getUnexpectedResponseMessage('passwordReset'))
  }
  return body
}

function isOrganization(value) {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof value.organizationId === 'string' &&
    typeof value.name === 'string' &&
    (value.emailDomain === undefined || typeof value.emailDomain === 'string') &&
    ['active', 'inactive'].includes(value.status)
  )
}

function isOrganizationAdmin(value) {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof value.email === 'string' &&
    typeof value.name === 'string' &&
    typeof value.organizationId === 'string' &&
    value.role === 'org_admin'
  )
}

async function organizationRequest(token, url, operation, options = {}) {
  let response
  try {
    response = await fetch(url, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    })
  } catch {
    throw new UserFacingError(getNetworkErrorMessage(operation))
  }
  const body = await readJsonBody(response, operation)
  if (!response.ok) {
    throwApiError(response, operation)
  }
  return body
}

export async function listOrganizations(token) {
  const url = resolveApiEndpoint(apiConfig, 'authOrganizations')
  const body = await organizationRequest(token, url, 'organizationAdmin')
  if (
    !Array.isArray(body) ||
    body.some((organization) => !isOrganization(organization))
  ) {
    throw new UserFacingError(getUnexpectedResponseMessage('organizationAdmin'))
  }
  return body
}

export async function createOrganization(token, input) {
  const url = resolveApiEndpoint(apiConfig, 'authOrganizations')
  const body = await organizationRequest(token, url, 'organizationAdmin', {
    method: 'POST',
    body: JSON.stringify(input),
  })
  if (!isOrganization(body)) {
    throw new UserFacingError(getUnexpectedResponseMessage('organizationAdmin'))
  }
  return body
}

export async function updateOrganization(token, organizationId, updates) {
  const baseUrl = resolveApiEndpoint(apiConfig, 'authOrganizations')
  const body = await organizationRequest(
    token,
    `${baseUrl}/${encodeURIComponent(organizationId)}`,
    'organizationAdmin',
    { method: 'PATCH', body: JSON.stringify(updates) },
  )
  if (!isOrganization(body)) {
    throw new UserFacingError(getUnexpectedResponseMessage('organizationAdmin'))
  }
  return body
}

export async function deleteOrganization(token, organizationId) {
  const baseUrl = resolveApiEndpoint(apiConfig, 'authOrganizations')
  return organizationRequest(
    token,
    `${baseUrl}/${encodeURIComponent(organizationId)}`,
    'organizationAdmin',
    { method: 'DELETE' },
  )
}

export async function listOrganizationAdmins(token, organizationId) {
  const baseUrl = resolveApiEndpoint(apiConfig, 'authOrganizations')
  const body = await organizationRequest(
    token,
    `${baseUrl}/${encodeURIComponent(organizationId)}/org-admins`,
    'organizationAdmin',
  )
  if (
    typeof body !== 'object' ||
    body === null ||
    !Array.isArray(body.orgAdmins) ||
    body.orgAdmins.some((admin) => (
      typeof admin.email !== 'string' ||
      typeof admin.name !== 'string' ||
      typeof admin.organizationId !== 'string'
    ))
  ) {
    throw new UserFacingError(getUnexpectedResponseMessage('organizationAdmin'))
  }
  return body.orgAdmins
}

export async function createOrganizationAdmin(token, input) {
  const url = resolveApiEndpoint(apiConfig, 'authOrgAdmins')
  const body = await organizationRequest(token, url, 'organizationAdmin', {
    method: 'POST',
    body: JSON.stringify(input),
  })
  if (
    typeof body !== 'object' ||
    body === null ||
    body.message !== 'Organization admin created'
  ) {
    throw new UserFacingError(getUnexpectedResponseMessage('organizationAdmin'))
  }
  return body
}

export async function createOrganizationAccount(token, role, input) {
  const endpointByRole = {
    org_manager: 'authOrgManagers',
    teacher: 'authTeachers',
    student: 'authStudents',
  }
  const messageByRole = {
    org_manager: 'Organization manager created',
    teacher: 'Teacher account created',
    student: 'Student account created',
  }
  const endpoint = endpointByRole[role]
  if (!endpoint) {
    throw new UserFacingError('This account type cannot be created here.')
  }
  const url = resolveApiEndpoint(apiConfig, endpoint)
  const body = await organizationRequest(token, url, 'organizationAdmin', {
    method: 'POST',
    body: JSON.stringify(input),
  })
  if (
    typeof body !== 'object' ||
    body === null ||
    body.message !== messageByRole[role]
  ) {
    throw new UserFacingError(getUnexpectedResponseMessage('organizationAdmin'))
  }
  return body
}

export async function updateOrganizationAdmin(token, email, updates) {
  const baseUrl = resolveApiEndpoint(apiConfig, 'authOrgAdmins')
  const body = await organizationRequest(
    token,
    `${baseUrl}/${encodeURIComponent(email)}`,
    'organizationAdmin',
    { method: 'PATCH', body: JSON.stringify(updates) },
  )
  if (!isOrganizationAdmin(body)) {
    throw new UserFacingError(getUnexpectedResponseMessage('organizationAdmin'))
  }
  return body
}

export async function deleteOrganizationAdmin(token, email) {
  const baseUrl = resolveApiEndpoint(apiConfig, 'authOrgAdmins')
  return organizationRequest(
    token,
    `${baseUrl}/${encodeURIComponent(email)}`,
    'organizationAdmin',
    { method: 'DELETE' },
  )
}
