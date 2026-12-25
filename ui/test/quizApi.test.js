import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { apiConfig } from '../src/config.js'
import {
  assignQuiz,
  createQuiz,
  getStudentAssignments,
  getTeacherQuizzes,
  startQuiz,
  updateQuiz,
} from '../src/api/quizApi.js'
import { UserFacingError } from '../src/api/userFacingErrors.js'

function createResponse(status, body) {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  }
}

async function withMockedApi(mockFetch, run) {
  const originalFetch = globalThis.fetch
  const originalBaseUrl = apiConfig.apiBaseUrl
  globalThis.fetch = mockFetch
  apiConfig.apiBaseUrl = 'https://api.example.com'

  try {
    return await run()
  } finally {
    globalThis.fetch = originalFetch
    apiConfig.apiBaseUrl = originalBaseUrl
  }
}

describe('quiz API', () => {
  it('creates a quiz using the selected question IDs and authenticated teacher session', async () => {
    const details = {
      quizId: 'biology-midterm',
      questionCount: 2,
      topic: 'biology',
      revealScore: false,
    }
    const questionIds = ['a'.repeat(24), 'b'.repeat(24)]
    const result = await withMockedApi(async (url, options) => {
      assert.equal(new URL(url).pathname, '/quiz')
      assert.equal(options.method, 'POST')
      assert.equal(options.headers.Authorization, 'Bearer teacher-token')
      assert.deepEqual(JSON.parse(options.body), { ...details, questionIds })
      return createResponse(201, {
        quizId: details.quizId,
        questionCount: 2,
        questionIds,
      })
    }, () => createQuiz('teacher-token', details, questionIds))

    assert.equal(result.quizId, details.quizId)
  })

  it('shows a safe message when the quiz ID is already taken', async () => {
    await withMockedApi(
      async () => createResponse(409, { error: 'internal database detail' }),
      async () => {
        await assert.rejects(
          createQuiz(
            'teacher-token',
            { quizId: 'biology-midterm', questionCount: 1, topic: 'biology' },
            ['a'.repeat(24)],
          ),
          (error) => {
            assert.ok(error instanceof UserFacingError)
            assert.equal(error.message, 'That quiz ID is already in use. Choose a different ID.')
            assert.equal(error.message.includes('internal database detail'), false)
            return true
          },
        )
      },
    )
  })

  it('lists owned quizzes and updates a quiz using the manager token', async () => {
    const calls = []
    await withMockedApi(async (url, options) => {
      const { pathname } = new URL(url)
      calls.push({ pathname, options })
      if (options.method === 'PATCH') {
        return createResponse(200, {
          quizId: 'biology-midterm',
          questionCount: 1,
          isActive: false,
          questionIds: ['a'.repeat(24)],
        })
      }
      return createResponse(200, [{
        quizId: 'biology-midterm',
        questionCount: 1,
        isActive: true,
        questionIds: ['a'.repeat(24)],
      }])
    }, async () => {
      assert.equal((await getTeacherQuizzes('teacher-token')).length, 1)
      const updated = await updateQuiz('teacher-token', 'biology-midterm', {
        isActive: false,
      })
      assert.equal(updated.isActive, false)
    })

    assert.equal(calls[0].pathname, '/quiz')
    assert.equal(calls[1].pathname, '/quiz/biology-midterm')
    assert.equal(calls[1].options.headers.Authorization, 'Bearer teacher-token')
  })

  it('assigns a quiz to selected students and handles student quiz start/listing', async () => {
    const calls = []
    await withMockedApi(async (url, options) => {
      const { pathname } = new URL(url)
      calls.push({ pathname, options })
      if (pathname.endsWith('/assign')) {
        assert.deepEqual(JSON.parse(options.body), {
          studentEmails: ['student@example.com'],
          groupIds: ['class-8a'],
        })
        return createResponse(201, {
          quizId: 'biology-midterm',
          assigned: ['student@example.com'],
          alreadyAssigned: [],
        })
      }
      if (pathname.endsWith('/start')) {
        return createResponse(201, {
          quizId: 'biology-midterm',
          questionCount: 1,
          status: 'assigned',
          questions: [{
            questionId: 'a'.repeat(24),
            text: 'Question',
            options: ['A', 'B'],
          }],
        })
      }
      return createResponse(200, [{
        quizId: 'biology-midterm',
        questionCount: 1,
        status: 'assigned',
        createdAt: '2026-01-01T00:00:00.000Z',
      }])
    }, async () => {
      assert.deepEqual(await assignQuiz('teacher-token', 'biology-midterm', [
        'student@example.com',
      ], ['class-8a']), {
        quizId: 'biology-midterm',
        assigned: ['student@example.com'],
        alreadyAssigned: [],
      })
      assert.equal((await getStudentAssignments('student-token')).length, 1)
      assert.equal((await startQuiz('student-token', 'biology-midterm')).questions.length, 1)
    })

    assert.deepEqual(calls.map(({ pathname }) => pathname), [
      '/quiz/biology-midterm/assign',
      '/quiz/assignments/mine',
      '/quiz/biology-midterm/start',
    ])
    assert.equal(calls[0].options.headers.Authorization, 'Bearer teacher-token')
    assert.equal(calls[1].options.headers.Authorization, 'Bearer student-token')
  })
})
