import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import appReducer, {
  authenticated,
  clearQuizDraft,
  loggedOut,
  setPage,
  setQuizDraft,
} from '../src/store/appSlice.js'

describe('Redux app state', () => {
  it('stores authentication and navigation in one slice', () => {
    const user = {
      profile: { name: 'Teacher', role: 'teacher', email: 'teacher@example.com' },
      session: { token: 'access-token', refreshToken: 'refresh-token' },
    }
    let state = appReducer(undefined, authenticated(user))
    assert.equal(state.page, 'dashboard')
    assert.equal(state.user, user)

    state = appReducer(state, setPage('teacher-progress'))
    assert.equal(state.page, 'teacher-progress')
  })

  it('stores quiz drafts and clears them on logout', () => {
    let state = appReducer(undefined, setQuizDraft({
      quizId: 'computer-test',
      questionCount: 5,
    }))
    assert.equal(state.quizDraft.quizId, 'computer-test')

    state = appReducer(state, clearQuizDraft())
    assert.equal(state.quizDraft, null)

    state = appReducer(state, loggedOut())
    assert.equal(state.page, 'landing')
    assert.equal(state.user, null)
  })
})
