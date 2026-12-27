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
    (value.emailDomain === undefined || typeof value.emailDomain === 'string') &&
    typeof value.mustChangePassword === 'boolean'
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

async function registerOrganization(input) {
  const response = await requestApi(
    'authOrganizationSignup',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        organizationId: input.organizationId,
        organizationName: input.organizationName,
        emailDomain: input.emailDomain.trim().replace(/^@/, '').toLowerCase(),
        adminName: input.adminName,
        emailLocalPart: input.emailLocalPart,
        password: input.password,
      }),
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

export async function registerAndAuthenticateOrganization(input) {
  await registerOrganization(input)
  try {
    const emailDomain = input.emailDomain.trim().replace(/^@/, '').toLowerCase()
    const emailLocalPart = input.emailLocalPart.trim().toLowerCase()
    return await authenticateUser({
      email: `${emailLocalPart}@${emailDomain}`,
      password: input.password,
    })
  } catch {
    throw new UserFacingError(
      "Your organization and admin account were created, but we couldn't sign you in. Please sign in to continue.",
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

function isOrganizationGroup(value, { includeMembers = false } = {}) {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof value.groupId === 'string' &&
    typeof value.name === 'string' &&
    Number.isSafeInteger(value.memberCount) &&
    (!includeMembers ||
      (Array.isArray(value.members) &&
        value.members.every(
          (member) =>
            member &&
            typeof member.email === 'string' &&
            typeof member.name === 'string',
        )))
  )
}

async function requestOrganizationGroup(token, path, operation, { method = 'GET', body } = {}) {
  const baseEndpoint = resolveApiEndpoint(apiConfig, 'authGroups').replace(/\/+$/, '')
  let response
  try {
    response = await fetch(`${baseEndpoint}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
  } catch {
    throw new UserFacingError(getNetworkErrorMessage(operation))
  }
  const responseBody = await readJsonBody(response, operation)
  if (!response.ok) throwApiError(response, operation)
  if (!responseBody || typeof responseBody !== 'object') {
    throw new UserFacingError(getUnexpectedResponseMessage(operation))
  }
  return responseBody
}

export async function listOrganizationGroups(token) {
  const body = await requestOrganizationGroup(token, '', 'organizationGroups')
  if (
    !Array.isArray(body.groups) ||
    body.groups.some((group) => !isOrganizationGroup(group))
  ) {
    throw new UserFacingError(getUnexpectedResponseMessage('organizationGroups'))
  }
  return body.groups
}

export async function getOrganizationGroup(token, groupId) {
  const body = await requestOrganizationGroup(
    token,
    `/${encodeURIComponent(groupId)}`,
    'organizationGroups',
  )
  if (!isOrganizationGroup(body.group, { includeMembers: true })) {
    throw new UserFacingError(getUnexpectedResponseMessage('organizationGroups'))
  }
  return body.group
}

export async function createOrganizationGroup(token, name) {
  const body = await requestOrganizationGroup(token, '', 'organizationGroups', {
    method: 'POST',
    body: { name },
  })
  if (!isOrganizationGroup(body.group)) {
    throw new UserFacingError(getUnexpectedResponseMessage('organizationGroups'))
  }
  return body.group
}

export async function renameOrganizationGroup(token, groupId, name) {
  const body = await requestOrganizationGroup(
    token,
    `/${encodeURIComponent(groupId)}`,
    'organizationGroups',
    { method: 'PATCH', body: { name } },
  )
  if (!isOrganizationGroup(body.group)) {
    throw new UserFacingError(getUnexpectedResponseMessage('organizationGroups'))
  }
  return body.group
}

export async function updateOrganizationGroupMembers(token, groupId, changes) {
  const body = await requestOrganizationGroup(
    token,
    `/${encodeURIComponent(groupId)}/members`,
    'organizationGroups',
    { method: 'PATCH', body: changes },
  )
  if (!isOrganizationGroup(body.group)) {
    throw new UserFacingError(getUnexpectedResponseMessage('organizationGroups'))
  }
  return body.group
}

export async function deleteOrganizationGroup(token, groupId) {
  const body = await requestOrganizationGroup(
    token,
    `/${encodeURIComponent(groupId)}`,
    'organizationGroups',
    { method: 'DELETE' },
  )
  if (typeof body.message !== 'string') {
    throw new UserFacingError(getUnexpectedResponseMessage('organizationGroups'))
  }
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

export async function changeOwnPassword(token, currentPassword, newPassword) {
  const response = await requestApi(
    'authPasswordChange',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ currentPassword, newPassword }),
    },
    'passwordChange',
  )
  const body = await readJsonBody(response, 'passwordChange')
  if (!response.ok) {
    throwApiError(response, 'passwordChange')
  }
  if (
    typeof body !== 'object' ||
    body === null ||
    typeof body.token !== 'string' ||
    body.mustChangePassword !== false
  ) {
    throw new UserFacingError(getUnexpectedResponseMessage('passwordChange'))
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

export async function getOrganizationSettings(token) {
  const url = resolveApiEndpoint(apiConfig, 'authOrganizationSettings')
  const body = await organizationRequest(token, url, 'organizationAdmin')
  if (!isOrganization(body)) {
    throw new UserFacingError(getUnexpectedResponseMessage('organizationAdmin'))
  }
  return body
}

export async function updateOrganizationSettings(token, updates) {
  const url = resolveApiEndpoint(apiConfig, 'authOrganizationSettings')
  const body = await organizationRequest(token, url, 'organizationAdmin', {
    method: 'PATCH',
    body: JSON.stringify(updates),
  })
  if (!isOrganization(body)) {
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

const organizationAccountRoles = ['org_manager', 'teacher', 'student']

export async function checkOrganizationAccountEmail(token, role, email) {
  if (!organizationAccountRoles.includes(role)) {
    throw new UserFacingError('This account type cannot be checked here.')
  }
  const baseUrl = resolveApiEndpoint(apiConfig, 'authOrganizationAccounts').replace(/\/+$/, '')
  const query = new URLSearchParams({ email })
  const body = await organizationRequest(
    token,
    `${baseUrl}/${encodeURIComponent(role)}/email-availability?${query}`,
    'organizationAccountAvailability',
  )
  if (typeof body?.available !== 'boolean') {
    throw new UserFacingError(getUnexpectedResponseMessage('organizationAccountAvailability'))
  }
  return body.available
}

function isOrganizationAccount(value) {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof value.email === 'string' &&
    typeof value.name === 'string' &&
    organizationAccountRoles.includes(value.role) &&
    typeof value.organizationId === 'string' &&
    (value.gender === undefined || typeof value.gender === 'string')
  )
}

export async function listOrganizationAccounts(token, role) {
  if (role !== 'all' && !organizationAccountRoles.includes(role)) {
    throw new UserFacingError('This account type cannot be managed here.')
  }
  const baseUrl = resolveApiEndpoint(apiConfig, 'authOrganizationAccounts')
  const body = await organizationRequest(
    token,
    `${baseUrl}/${encodeURIComponent(role)}`,
    'organizationAdmin',
  )
  if (
    typeof body !== 'object' ||
    body === null ||
    !Array.isArray(body.accounts) ||
    body.accounts.some((account) => !isOrganizationAccount(account))
  ) {
    throw new UserFacingError(getUnexpectedResponseMessage('organizationAdmin'))
  }
  return body.accounts
}

export async function updateOrganizationAccount(token, role, email, updates) {
  if (!organizationAccountRoles.includes(role)) {
    throw new UserFacingError('This account type cannot be managed here.')
  }
  const baseUrl = resolveApiEndpoint(apiConfig, 'authOrganizationAccounts')
  const body = await organizationRequest(
    token,
    `${baseUrl}/${encodeURIComponent(role)}/${encodeURIComponent(email)}`,
    'organizationAdmin',
    { method: 'PATCH', body: JSON.stringify(updates) },
  )
  if (!isOrganizationAccount(body) || body.role !== role) {
    throw new UserFacingError(getUnexpectedResponseMessage('organizationAdmin'))
  }
  return body
}

export async function deleteOrganizationAccount(token, role, email) {
  if (!organizationAccountRoles.includes(role)) {
    throw new UserFacingError('This account type cannot be managed here.')
  }
  const baseUrl = resolveApiEndpoint(apiConfig, 'authOrganizationAccounts')
  return organizationRequest(
    token,
    `${baseUrl}/${encodeURIComponent(role)}/${encodeURIComponent(email)}`,
    'organizationAdmin',
    { method: 'DELETE' },
  )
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
