import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  getInitialQuestionSelection,
  normalizeQuizDetails,
  toggleSelectedQuestion,
  validateQuizDetails,
} from '../src/utils/quizDetails.js'

describe('quiz details draft', () => {
  it('normalizes IDs and subjects and defaults score visibility to false', () => {
    const details = normalizeQuizDetails({
      quizId: '  Biology-Midterm ',
      questionCount: '12',
      topic: ' Biology ',
    })

    assert.deepEqual(details, {
      quizId: 'biology-midterm',
      questionCount: 12,
      topic: 'biology',
      revealScore: false,
    })
    assert.equal(validateQuizDetails(details), '')
  })

  it('allows teachers to opt into revealing scores', () => {
    const details = normalizeQuizDetails({
      quizId: 'biology-midterm',
      questionCount: '12',
      topic: 'biology',
      revealScore: true,
    })

    assert.equal(details.revealScore, true)
  })

  it('rejects invalid IDs, counts, and missing subjects', () => {
    const invalidDetails = [
      { quizId: 'internal', questionCount: 1, topic: 'biology' },
      { quizId: 'x', questionCount: 1, topic: 'biology' },
      { quizId: 'valid-quiz', questionCount: 101, topic: 'biology' },
      { quizId: 'valid-quiz', questionCount: 1.5, topic: 'biology' },
      { quizId: 'valid-quiz', questionCount: 1, topic: '' },
    ]

    for (const details of invalidDetails) {
      assert.notEqual(validateQuizDetails(details), '')
    }
  })

  it('limits selection to the requested count while allowing selected questions to be removed', () => {
    const selected = ['question-1', 'question-2']
    assert.deepEqual(toggleSelectedQuestion(selected, 'question-3', 2), selected)
    assert.deepEqual(toggleSelectedQuestion(selected, 'question-1', 2), ['question-2'])
    assert.deepEqual(toggleSelectedQuestion(selected, 'question-3', 3), [
      'question-1',
      'question-2',
      'question-3',
    ])
  })

  it('preselects imported questions when they fit and preserves an edited selection', () => {
    const imported = ['question-1', 'question-2']
    assert.deepEqual(getInitialQuestionSelection([], 2), [])
    assert.deepEqual(getInitialQuestionSelection(imported, 3), imported)
    assert.deepEqual(getInitialQuestionSelection(imported, 1), [])
    assert.deepEqual(
      getInitialQuestionSelection(imported, 1, ['question-2']),
      ['question-2'],
    )
  })
})
