import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { apiConfig } from '../src/config.js'
import { createQuestion, getQuestionSubjects } from '../src/api/questionApi.js'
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

describe('question API', () => {
  it('loads unique normalized subjects from the question bank', async () => {
    const subjects = await withMockedApi(async (url, options) => {
      assert.equal(new URL(url).pathname, '/questions/subjects')
      assert.equal(options.headers.Authorization, 'Bearer teacher-token')
      return createResponse(200, {
        subjects: ['Mathematics', ' mathematics ', 'Science'],
      })
    }, () => getQuestionSubjects('teacher-token'))

    assert.deepEqual(subjects, ['mathematics', 'science'])
  })

  it('creates a question using the authenticated teacher session', async () => {
    const input = {
      text: 'What is 2 + 2?',
      options: ['3', '4'],
      correctIndex: 1,
      topic: 'mathematics',
    }

    const result = await withMockedApi(async (url, options) => {
      assert.equal(new URL(url).pathname, '/questions')
      assert.equal(options.method, 'POST')
      assert.equal(options.headers.Authorization, 'Bearer teacher-token')
      assert.deepEqual(JSON.parse(options.body), input)
      return createResponse(201, { _id: 'question-id', ...input })
    }, () => createQuestion('teacher-token', input))

    assert.equal(result._id, 'question-id')
  })

  it('does not expose raw API errors when listing subjects fails', async () => {
    await withMockedApi(
      async () => createResponse(500, { error: 'sensitive backend details' }),
      async () => {
        await assert.rejects(getQuestionSubjects('teacher-token'), (error) => {
          assert.ok(error instanceof UserFacingError)
          assert.equal(error.message, "We couldn't load subjects right now. Please try again.")
          assert.equal(error.message.includes('sensitive backend details'), false)
          return true
        })
      },
    )
  })
})
