import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { apiConfig } from '../src/config.js'
import { createQuiz } from '../src/api/quizApi.js'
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
})
