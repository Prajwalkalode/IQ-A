const endpointSettings = {
  authOrganizationSignup: {
    environmentVariable: 'VITE_AUTH_ORGANIZATION_SIGNUP_ENDPOINT',
    defaultPath: '/auth/organization-signup',
  },
  authLogin: {
    environmentVariable: 'VITE_AUTH_LOGIN_ENDPOINT',
    defaultPath: '/auth/login',
  },
  authRefresh: {
    environmentVariable: 'VITE_AUTH_REFRESH_ENDPOINT',
    defaultPath: '/auth/refresh',
  },
  authProfile: {
    environmentVariable: 'VITE_AUTH_PROFILE_ENDPOINT',
    defaultPath: '/auth/profile',
  },
  authStudents: {
    environmentVariable: 'VITE_AUTH_STUDENTS_ENDPOINT',
    defaultPath: '/auth/students',
  },
  authTeachers: {
    environmentVariable: 'VITE_AUTH_TEACHERS_ENDPOINT',
    defaultPath: '/auth/teachers',
  },
  authOrgManagers: {
    environmentVariable: 'VITE_AUTH_ORG_MANAGERS_ENDPOINT',
    defaultPath: '/auth/org-managers',
  },
  authLogout: {
    environmentVariable: 'VITE_AUTH_LOGOUT_ENDPOINT',
    defaultPath: '/auth/logout',
  },
  authPasswordCheck: {
    environmentVariable: 'VITE_AUTH_PASSWORD_CHECK_ENDPOINT',
    defaultPath: '/auth/password/check',
  },
  authPasswordReset: {
    environmentVariable: 'VITE_AUTH_PASSWORD_RESET_ENDPOINT',
    defaultPath: '/auth/password/reset',
  },
  authPasswordChange: {
    environmentVariable: 'VITE_AUTH_PASSWORD_CHANGE_ENDPOINT',
    defaultPath: '/auth/password/change',
  },
  authOrganizations: {
    environmentVariable: 'VITE_AUTH_ORGANIZATIONS_ENDPOINT',
    defaultPath: '/auth/organizations',
  },
  authOrgAdmins: {
    environmentVariable: 'VITE_AUTH_ORG_ADMINS_ENDPOINT',
    defaultPath: '/auth/org-admins',
  },
  authOrganizationAccounts: {
    environmentVariable: 'VITE_AUTH_ORGANIZATION_ACCOUNTS_ENDPOINT',
    defaultPath: '/auth/organization/accounts',
  },
  authGroups: {
    environmentVariable: 'VITE_AUTH_GROUPS_ENDPOINT',
    defaultPath: '/auth/groups',
  },
  authOrganizationSettings: {
    environmentVariable: 'VITE_AUTH_ORGANIZATION_SETTINGS_ENDPOINT',
    defaultPath: '/auth/organization',
  },
  questions: {
    environmentVariable: 'VITE_QUESTIONS_ENDPOINT',
    defaultPath: '/questions',
  },
  quiz: {
    environmentVariable: 'VITE_QUIZ_ENDPOINT',
    defaultPath: '/quiz',
  },
  submissions: {
    environmentVariable: 'VITE_SUBMISSIONS_ENDPOINT',
    defaultPath: '/submissions',
  },
}

export function createApiConfig(environment = {}) {
  const apiBaseUrl = environment.VITE_API_BASE_URL?.trim().replace(/\/+$/, '') ?? ''
  const endpoints = Object.fromEntries(
    Object.entries(endpointSettings).map(([name, setting]) => [
      name,
      environment[setting.environmentVariable]?.trim() || setting.defaultPath,
    ]),
  )

  return { apiBaseUrl, endpoints }
}

export function resolveApiEndpoint(config, endpointName) {
  const setting = endpointSettings[endpointName]
  if (!setting) {
    throw new Error(`Unknown API endpoint: ${endpointName}.`)
  }

  const endpointPath = config.endpoints[endpointName]
  if (!endpointPath.startsWith('/') || endpointPath.startsWith('//')) {
    throw new Error(`${setting.environmentVariable} must be a path starting with "/".`)
  }
  if (!config.apiBaseUrl) {
    throw new Error('VITE_API_BASE_URL is not configured in ui/.env or the build environment.')
  }

  return `${config.apiBaseUrl}${endpointPath}`
}

export const apiConfig = createApiConfig(import.meta.env ?? {})
