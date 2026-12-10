import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { getTeacherGreeting } from '../src/utils/teacherGreeting.js'

describe('teacher greeting', () => {
  it('uses the time of day, first name, and matching honorific', () => {
    assert.equal(
      getTeacherGreeting({ name: 'Arun Kumar', gender: 'male' }, new Date(2026, 0, 1, 8)),
      'Good morning, Arun Sir.',
    )
    assert.equal(
      getTeacherGreeting({ name: 'Maya Rao', gender: 'female' }, new Date(2026, 0, 1, 14)),
      "Good afternoon, Maya Ma'am.",
    )
    assert.equal(
      getTeacherGreeting({ name: 'Lee Park', gender: 'female' }, new Date(2026, 0, 1, 19)),
      "Good evening, Lee Ma'am.",
    )
  })

  it('uses a neutral greeting for other, undisclosed, or missing gender', () => {
    const afternoon = new Date(2026, 0, 1, 14)

    assert.equal(
      getTeacherGreeting({ name: 'Alex Morgan', gender: 'other' }, afternoon),
      'Good afternoon, Alex.',
    )
    assert.equal(
      getTeacherGreeting({ name: 'Alex Morgan', gender: 'prefer_not_to_say' }, afternoon),
      'Good afternoon, Alex.',
    )
    assert.equal(getTeacherGreeting({ name: 'Alex Morgan' }, afternoon), 'Good afternoon, Alex.')
  })
})
