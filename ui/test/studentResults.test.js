import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { getAttemptOutcome, getRecentResults } from '../src/utils/studentResults.js'

describe('student results visibility window', () => {
  it('includes results submitted within the last 24 hours', () => {
    const now = Date.parse('2026-12-13T12:00:00.000Z')
    const results = [
      { quizId: 'recent', submittedAt: '2026-12-12T12:00:01.000Z' },
      { quizId: 'expired', submittedAt: '2026-12-12T12:00:00.000Z' },
      { quizId: 'future', submittedAt: '2026-12-13T12:00:01.000Z' },
    ]

    assert.deepEqual(getRecentResults(results, now), [results[0]])
  })

  it('classifies history outcomes at the 60 percent threshold', () => {
    assert.equal(getAttemptOutcome({ historyPercentage: 59 }), 'Failed')
    assert.equal(getAttemptOutcome({ historyPercentage: 60 }), 'Passed')
    assert.equal(getAttemptOutcome({ percentage: 60 }), 'Passed')
    assert.equal(getAttemptOutcome({}), '—')
  })
})
