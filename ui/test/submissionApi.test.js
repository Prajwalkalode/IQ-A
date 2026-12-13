import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { apiConfig } from '../src/config.js'
import {
  getQuizSubmissions,
  getStudentSubmission,
  submitQuiz,
} from '../src/api/submissionApi.js'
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

  it('loads the signed-in student result and preserves the teacher score-visibility response', async () => {
    const originalFetch = globalThis.fetch
    const originalBaseUrl = apiConfig.apiBaseUrl
    apiConfig.apiBaseUrl = 'https://api.example.com'
    globalThis.fetch = async (url, options) => {
      assert.equal(new URL(url).pathname, '/submissions/quiz/math%20quiz/mine')
      assert.equal(options.headers.Authorization, 'Bearer student-token')
      return createResponse(200, {
        quizId: 'math quiz',
        submittedAt: '2026-01-01T00:00:00.000Z',
        status: 'submitted',
      })
    }

    try {
      const result = await getStudentSubmission('student-token', 'math quiz')
      assert.deepEqual(result, {
        quizId: 'math quiz',
        submittedAt: '2026-01-01T00:00:00.000Z',
        status: 'submitted',
      })
      assert.equal(Object.hasOwn(result, 'score'), false)
    } finally {
      globalThis.fetch = originalFetch
      apiConfig.apiBaseUrl = originalBaseUrl
    }
  })

  it('loads a visible score and rejects malformed result payloads', async () => {
    const originalFetch = globalThis.fetch
    const originalBaseUrl = apiConfig.apiBaseUrl
    apiConfig.apiBaseUrl = 'https://api.example.com'
    let responseBody = {
      quizId: 'biology-midterm',
      submittedAt: '2026-01-01T00:00:00.000Z',
      status: 'submitted',
      score: 8,
      total: 10,
      percentage: 80,
    }
    globalThis.fetch = async () => createResponse(200, responseBody)

    try {
      assert.deepEqual(
        await getStudentSubmission('student-token', 'biology-midterm'),
        responseBody,
      )

      responseBody = { ...responseBody, score: '8' }
      await assert.rejects(
        getStudentSubmission('student-token', 'biology-midterm'),
        (error) => {
          assert.ok(error instanceof UserFacingError)
          assert.equal(error.message, "We couldn't load your test results right now. Please try again.")
          return true
        },
      )
    } finally {
      globalThis.fetch = originalFetch
      apiConfig.apiBaseUrl = originalBaseUrl
    }
  })

  it('loads teacher quiz progress reports', async () => {
    const originalFetch = globalThis.fetch
    const originalBaseUrl = apiConfig.apiBaseUrl
    apiConfig.apiBaseUrl = 'https://api.example.com'
    const report = {
      quizId: 'computer-test',
      summary: {
        submissions: 1,
        averagePercentage: 80,
      },
      submissions: [{
        studentEmail: 'student@example.com',
        score: 8,
        total: 10,
        percentage: 80,
        submittedAt: '2026-01-01T00:00:00.000Z',
      }],
    }
    globalThis.fetch = async (url, options) => {
      assert.equal(new URL(url).pathname, '/submissions/quiz/computer-test')
      assert.equal(options.headers.Authorization, 'Bearer teacher-token')
      return createResponse(200, report)
    }

    try {
      assert.deepEqual(
        await getQuizSubmissions('teacher-token', 'computer-test'),
        report,
      )
    } finally {
      globalThis.fetch = originalFetch
      apiConfig.apiBaseUrl = originalBaseUrl
    }
  })
})
