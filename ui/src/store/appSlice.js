import { createSlice } from '@reduxjs/toolkit'

export const REFRESH_TOKEN_STORAGE_KEY = 'iq-a-refresh-token'

export function readStoredSession(storage = window.sessionStorage) {
  try {
    return {
      refreshToken: storage.getItem(REFRESH_TOKEN_STORAGE_KEY),
      notice: '',
    }
  } catch {
    return {
      refreshToken: null,
      notice: 'This browser could not access session storage. Please sign in again.',
    }
  }
}

const storedSession = typeof window === 'undefined'
  ? { refreshToken: null, notice: '' }
  : readStoredSession()

const appSlice = createSlice({
  name: 'app',
  initialState: {
    page: storedSession.notice ? 'student-login' : 'landing',
    user: null,
    quizDraft: null,
    isRestoringSession: Boolean(storedSession.refreshToken),
    restoreInFlight: false,
    refreshToken: storedSession.refreshToken,
    restoreNotice: storedSession.notice,
  },
  reducers: {
    setPage(state, action) {
      state.page = action.payload
    },
    setUser(state, action) {
      state.user = action.payload
    },
    setQuizDraft(state, action) {
      state.quizDraft = action.payload
    },
    clearQuizDraft(state) {
      state.quizDraft = null
    },
    setRestoreNotice(state, action) {
      state.restoreNotice = action.payload
    },
    restoreStarted(state) {
      state.isRestoringSession = true
      state.restoreInFlight = true
    },
    restoreSucceeded(state, action) {
      state.user = action.payload
      state.page = 'dashboard'
      state.isRestoringSession = false
      state.restoreInFlight = false
    },
    restoreFailed(state) {
      state.restoreNotice = 'Your session could not be restored. Please sign in again.'
      state.page = 'student-login'
      state.isRestoringSession = false
      state.restoreInFlight = false
      state.user = null
      state.refreshToken = null
    },
    authenticated(state, action) {
      state.restoreNotice = ''
      state.user = action.payload
      state.page = 'dashboard'
      state.refreshToken = action.payload.session?.refreshToken || null
    },
    loggedOut(state) {
      state.user = null
      state.quizDraft = null
      state.page = 'landing'
      state.refreshToken = null
    },
  },
})

export const {
  authenticated,
  clearQuizDraft,
  loggedOut,
  restoreFailed,
  restoreStarted,
  restoreSucceeded,
  setPage,
  setQuizDraft,
  setRestoreNotice,
  setUser,
} = appSlice.actions

export default appSlice.reducer
