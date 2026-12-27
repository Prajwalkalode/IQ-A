import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { filterAssignmentRecipients } from '../src/utils/assignmentRecipients.js'

const students = [
  { name: 'Asha Rao', email: 'asha@example.edu' },
  { name: 'Ben Shah', email: 'ben@example.edu' },
]
const groups = [
  { name: 'Class 8A', groupId: 'class-8a' },
  { name: 'Class 9B', groupId: 'class-9b' },
]

describe('quiz assignment recipient search', () => {
  it('matches students and groups independently without case sensitivity', () => {
    assert.deepEqual(filterAssignmentRecipients(students, groups, '  ASHA '), {
      students: [students[0]],
      groups: [],
    })
    assert.deepEqual(filterAssignmentRecipients(students, groups, 'CLASS-9B'), {
      students: [],
      groups: [groups[1]],
    })
  })

  it('shows all recipients for an empty query', () => {
    assert.deepEqual(filterAssignmentRecipients(students, groups, '  '), {
      students,
      groups,
    })
  })
})
