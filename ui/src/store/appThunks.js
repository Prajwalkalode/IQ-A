import { createAsyncThunk } from '@reduxjs/toolkit'
import { logoutUser, restoreUser } from '../api/identityApi'
import {
  authenticated,
  loggedOut,
  restoreFailed,
  restoreStarted,
  restoreSucceeded,
  REFRESH_TOKEN_STORAGE_KEY,
} from './appSlice'

export const restoreStoredSession = createAsyncThunk(
  'app/restoreStoredSession',
  async ({ refreshToken }, { dispatch, getState, rejectWithValue }) => {
    if (!refreshToken) {
      return rejectWithValue('No stored session')
    }
    if (getState().app.restoreInFlight) {
      return rejectWithValue('Session restore already in progress')
    }
    dispatch(restoreStarted())
    try {
      const restoredUser = await restoreUser(refreshToken, (rotatedRefreshToken) => {
        window.sessionStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, rotatedRefreshToken)
      })
      dispatch(restoreSucceeded(restoredUser))
      return restoredUser
    } catch {
      window.sessionStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY)
      dispatch(restoreFailed())
      return rejectWithValue('Session restore failed')
    }
  },
)

export const authenticateStoredUser = (authenticatedUser) =>
  async (dispatch) => {
    try {
      window.sessionStorage.setItem(
        REFRESH_TOKEN_STORAGE_KEY,
        authenticatedUser.session.refreshToken,
      )
    } catch {
      try {
        await logoutUser(authenticatedUser.session.refreshToken)
      } catch {
        throw new Error(
          'This browser could not save the session, and the sign-in session could not be revoked.',
        )
      }
      throw new Error('This browser could not save the session. Please enable session storage.')
    }
    dispatch(authenticated(authenticatedUser))
  }

export const logoutStoredSession = () =>
  async (dispatch, getState) => {
    const user = getState().app.user
    if (!user) return
    await logoutUser(user.session.refreshToken)
    window.sessionStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY)
    dispatch(loggedOut())
  }
