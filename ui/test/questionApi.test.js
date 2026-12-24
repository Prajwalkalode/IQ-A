import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { apiConfig } from '../src/config.js'
import {
  createQuestion,
  getQuestionSubjects,
  getQuestions,
  getQuestionTags,
  importQuestions,
  updateQuestionTags,
} from '../src/api/questionApi.js'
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
      tags: ['algebra'],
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

  it('imports multiple questions with the selected topic in one authenticated request', async () => {
    const questions = [
      { text: 'First', options: ['A', 'B', 'C', 'D'], correctIndex: 0, tags: [] },
      { text: 'Second', options: ['A', 'B', 'C', 'D'], correctIndex: 3, tags: ['science'] },
    ]
    const imported = await withMockedApi(async (url, options) => {
      assert.equal(new URL(url).pathname, '/questions/bulk')
      assert.equal(options.method, 'POST')
      assert.equal(options.headers.Authorization, 'Bearer teacher-token')
      assert.deepEqual(JSON.parse(options.body), { topic: 'science', questions })
      return createResponse(201, {
        questions: questions.map((question, index) => ({
          _id: `question-${index}`,
          ...question,
          topic: 'science',
        })),
      })
    }, () => importQuestions('teacher-token', 'science', questions))

    assert.deepEqual(imported.map(({ _id }) => _id), ['question-0', 'question-1'])
  })

  it('loads one subject page with authenticated, encoded pagination parameters', async () => {
    const result = await withMockedApi(async (url, options) => {
      const requestUrl = new URL(url)
      assert.equal(requestUrl.pathname, '/questions')
      assert.equal(requestUrl.searchParams.get('topic'), 'world history')
      assert.equal(requestUrl.searchParams.get('page'), '2')
      assert.equal(requestUrl.searchParams.get('limit'), '10')
      assert.equal(options.headers.Authorization, 'Bearer teacher-token')
      return createResponse(200, {
        questions: [
          {
            _id: 'question-id',
            text: 'When did it happen?',
            options: ['Earlier', 'Later'],
            correctIndex: 1,
            createdAt: '2026-12-12T12:00:00.000Z',
          },
        ],
        total: 11,
        page: 2,
        limit: 10,
      })
    }, () => getQuestions('teacher-token', {
      topic: 'world history',
      search: 'Ancient',
      tags: ['history', 'classical'],
      tagMatch: 'all',
      page: 2,
      limit: 10,
    }))

    assert.equal(result.total, 11)
    assert.equal(result.questions[0].options[result.questions[0].correctIndex], 'Later')
  })

  it('encodes text and any/all tag filters in question list requests', async () => {
    await withMockedApi(async (url) => {
      const requestUrl = new URL(url)
      assert.equal(requestUrl.searchParams.get('search'), 'Linear algebra')
      assert.deepEqual(requestUrl.searchParams.getAll('tags'), ['algebra', 'geometry'])
      assert.equal(requestUrl.searchParams.get('tagMatch'), 'any')
      return createResponse(200, {
        questions: [],
        total: 0,
        page: 1,
        limit: 10,
      })
    }, () => getQuestions('teacher-token', {
      search: 'Linear algebra',
      tags: ['algebra', 'geometry'],
      tagMatch: 'any',
    }))
  })

  it('loads unique normalized tags for the selected subject', async () => {
    const tags = await withMockedApi(async (url) => {
      const requestUrl = new URL(url)
      assert.equal(requestUrl.pathname, '/questions/tags')
      assert.equal(requestUrl.searchParams.get('topic'), 'math')
      return createResponse(200, { tags: ['Algebra', ' algebra ', 'Geometry'] })
    }, () => getQuestionTags('teacher-token', 'math'))
    assert.deepEqual(tags, ['algebra', 'geometry'])
  })

  it('updates tags for a question with the authenticated teacher token', async () => {
    const result = await withMockedApi(async (url, options) => {
      assert.equal(new URL(url).pathname, '/questions/question-id/tags')
      assert.equal(options.method, 'PUT')
      assert.equal(options.headers.Authorization, 'Bearer teacher-token')
      assert.deepEqual(JSON.parse(options.body), { tags: ['algebra', 'core'] })
      return createResponse(200, { _id: 'question-id', tags: ['algebra', 'core'] })
    }, () => updateQuestionTags('teacher-token', 'question-id', ['algebra', 'core']))
    assert.deepEqual(result.tags, ['algebra', 'core'])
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

  it('does not expose raw API errors when importing questions fails', async () => {
    await withMockedApi(
      async () => createResponse(500, { error: 'sensitive backend details' }),
      async () => {
        await assert.rejects(
          importQuestions('teacher-token', 'math', [{
            text: 'Question',
            options: ['A', 'B', 'C', 'D'],
            correctIndex: 0,
          }]),
          (error) => {
            assert.ok(error instanceof UserFacingError)
            assert.equal(
              error.message,
              "We couldn't import these questions right now. Please try again.",
            )
            assert.equal(error.message.includes('sensitive backend details'), false)
            return true
          },
        )
      },
    )
  })

  it('does not expose raw API errors when loading questions fails', async () => {
    await withMockedApi(
      async () => createResponse(500, { error: 'sensitive backend details' }),
      async () => {
        await assert.rejects(
          getQuestions('teacher-token', { topic: 'mathematics' }),
          (error) => {
            assert.ok(error instanceof UserFacingError)
            assert.equal(error.message, "We couldn't load questions right now. Please try again.")
            assert.equal(error.message.includes('sensitive backend details'), false)
            return true
          },
        )
      },
    )
  })
})
