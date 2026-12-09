function getApiBaseUrl() {
  const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '')
  if (!apiBaseUrl) {
    throw new Error('VITE_API_BASE_URL is not configured in ui/.env.')
  }
  return apiBaseUrl
}
function getApiEndpoint(endpoint, variableName) {
  const endpointPath = endpoint?.trim()
  if (!endpointPath) {
    throw new Error(`${variableName} is not configured in ui/.env.`)
  }
  if (!endpointPath.startsWith('/')) {
    throw new Error(`${variableName} must be a path starting with "/".`)
  }
  return `${getApiBaseUrl()}${endpointPath}`
}
async function readJsonBody(response) {
  if (response.status === 204) {
    return undefined
  }
  try {
    return await response.json()
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`The server returned an invalid response (${response.status}).`)
    }
    throw error
  }
}
function getErrorMessage(value) {
  if (
    typeof value === 'object' &&
    value !== null &&
    'error' in value &&
    typeof value.error === 'string'
  ) {
    return value.error
  }
  return undefined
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
function isStudentProfile(value) {
  return (
    typeof value === 'object' &&
    value !== null &&
    'name' in value &&
    typeof value.name === 'string' &&
    'email' in value &&
    typeof value.email === 'string' &&
    'role' in value &&
    (value.role === 'admin' || value.role === 'teacher' || value.role === 'student')
  )
}
function throwApiError(response, responseBody, action) {
  throw new Error(
    getErrorMessage(responseBody) ?? `${action} failed with status ${response.status}.`,
  )
}
async function revokeSession(refreshToken) {
  const response = await fetch(
    getApiEndpoint(import.meta.env.VITE_AUTH_LOGOUT_ENDPOINT, 'VITE_AUTH_LOGOUT_ENDPOINT'),
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refreshToken }),
    },
  )
  if (!response.ok) {
    throwApiError(response, await readJsonBody(response), 'Logout')
  }
}
export async function registerStudent(input) {
  const response = await fetch(
    getApiEndpoint(import.meta.env.VITE_AUTH_SIGNUP_ENDPOINT, 'VITE_AUTH_SIGNUP_ENDPOINT'),
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(input),
    },
  )
  const responseBody = await readJsonBody(response)
  if (!response.ok) {
    throwApiError(response, responseBody, 'Student sign-up')
  }
  if (!isSignupResponse(responseBody)) {
    throw new Error('The server returned an unexpected sign-up response.')
  }
}
export async function authenticateStudent(credentials) {
  const loginResponse = await fetch(
    getApiEndpoint(import.meta.env.VITE_AUTH_LOGIN_ENDPOINT, 'VITE_AUTH_LOGIN_ENDPOINT'),
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(credentials),
    },
  )
  const loginBody = await readJsonBody(loginResponse)
  if (!loginResponse.ok) {
    throwApiError(loginResponse, loginBody, 'Student sign-in')
  }
  if (!isAuthSession(loginBody)) {
    throw new Error('The server returned an unexpected sign-in response.')
  }
  try {
    const profileResponse = await fetch(
      getApiEndpoint(import.meta.env.VITE_AUTH_PROFILE_ENDPOINT, 'VITE_AUTH_PROFILE_ENDPOINT'),
      {
        headers: {
          Authorization: `Bearer ${loginBody.token}`,
        },
      },
    )
    const profileBody = await readJsonBody(profileResponse)
    if (!profileResponse.ok) {
      throwApiError(profileResponse, profileBody, 'Loading your profile')
    }
    if (!isStudentProfile(profileBody)) {
      throw new Error('The server returned an unexpected profile response.')
    }
    if (profileBody.role !== 'student') {
      throw new Error('This sign-in is for student accounts only.')
    }
    return { session: loginBody, profile: profileBody }
  } catch (error) {
    try {
      await revokeSession(loginBody.refreshToken)
    } catch {
      const message =
        error instanceof Error ? error.message : 'Student sign-in could not be completed.'
      throw new Error(`${message} The sign-in session could not be revoked.`)
    }
    throw error
  }
}
export async function logoutStudent(refreshToken) {
  await revokeSession(refreshToken)
}
