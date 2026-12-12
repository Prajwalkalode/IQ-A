import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { apiConfig } from '../src/config.js'
import { submitQuiz } from '../src/api/submissionApi.js'
import { UserFacingError } from '../src/api/userFacingErrors.js'

function createResponse(status, body) {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  }
}

describe('submission API', () => {
  it('submits the authenticated student answers through the configured endpoint', async () => {
    const originalFetch = globalThis.fetch
    const originalBaseUrl = apiConfig.apiBaseUrl
    apiConfig.apiBaseUrl = 'https://api.example.com'
    globalThis.fetch = async (url, options) => {
      assert.equal(new URL(url).pathname, '/submissions')
      assert.equal(options.headers.Authorization, 'Bearer student-token')
      assert.deepEqual(JSON.parse(options.body), {
        quizId: 'biology-midterm',
        answers: [{ questionId: 'a'.repeat(24), selectedIndex: 1 }],
      })
      return createResponse(201, {
        message: 'Submitted',
        submittedAt: '2026-01-01T00:00:00.000Z',
      })
    }

    try {
      const result = await submitQuiz('student-token', 'biology-midterm', [
        { questionId: 'a'.repeat(24), selectedIndex: 1 },
      ])
      assert.equal(result.message, 'Submitted')
    } finally {
      globalThis.fetch = originalFetch
      apiConfig.apiBaseUrl = originalBaseUrl
    }
  })

  it('does not expose submission service error details', async () => {
    const originalFetch = globalThis.fetch
    const originalBaseUrl = apiConfig.apiBaseUrl
    apiConfig.apiBaseUrl = 'https://api.example.com'
    globalThis.fetch = async () => createResponse(500, { error: 'internal detail' })

    try {
      await assert.rejects(
        submitQuiz('student-token', 'biology-midterm', []),
        (error) => {
          assert.ok(error instanceof UserFacingError)
          assert.equal(error.message, "We couldn't submit this quiz right now. Please try again.")
          return true
        },
      )
    } finally {
      globalThis.fetch = originalFetch
      apiConfig.apiBaseUrl = originalBaseUrl
    }
  })
})
