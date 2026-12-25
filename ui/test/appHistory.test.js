import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  getAppPageFromHistoryState,
  withAppPageHistoryState,
} from '../src/utils/appHistory.js'

describe('app browser history state', () => {
  it('reads only known app pages', () => {
    assert.equal(getAppPageFromHistoryState({ __iqaPage: 'teacher-quiz-details' }), 'teacher-quiz-details')
    assert.equal(getAppPageFromHistoryState({ __iqaPage: 'unknown' }), null)
    assert.equal(getAppPageFromHistoryState(null), null)
  })

  it('preserves other history state while recording an app page', () => {
    assert.deepEqual(
      withAppPageHistoryState({ external: 'state' }, 'dashboard'),
      { external: 'state', __iqaPage: 'dashboard' },
    )
  })
})
