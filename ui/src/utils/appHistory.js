const appHistoryStateKey = '__iqaPage'
const appPages = new Set([
  'landing',
  'signup-options',
  'student-login',
  'organization-signup',
  'forgot-password',
  'dashboard',
  'teacher-add-question',
  'teacher-questions',
  'teacher-quiz-details',
  'teacher-quiz-questions',
  'teacher-manage-quizzes',
  'teacher-progress',
])

export function getAppPageFromHistoryState(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    return null
  }
  const page = state[appHistoryStateKey]
  return appPages.has(page) ? page : null
}

export function withAppPageHistoryState(state, page) {
  const currentState =
    state && typeof state === 'object' && !Array.isArray(state) ? state : {}
  return { ...currentState, [appHistoryStateKey]: page }
}
