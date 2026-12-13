import { apiConfig, resolveApiEndpoint } from '../config.js'
import {
  getHttpErrorMessage,
  getNetworkErrorMessage,
  getUnexpectedResponseMessage,
  UserFacingError,
} from './userFacingErrors.js'

async function requestQuestions(token, options, operation, query = '') {
  let response
  try {
    response = await fetch(
      `${resolveApiEndpoint(apiConfig, 'questions')}${query}`,
      {
        ...options,
        headers: {
          ...options?.headers,
          Authorization: `Bearer ${token}`,
        },
      },
    )
  } catch {
    throw new UserFacingError(getNetworkErrorMessage(operation))
  }

  let body
  try {
    body = await response.json()
  } catch {
    throw new UserFacingError(getUnexpectedResponseMessage(operation))
  }

  if (!response.ok) {
    throw new UserFacingError(getHttpErrorMessage(operation, response.status))
  }
  return body
}

export async function getQuestionSubjects(token) {
  const body = await requestQuestions(
    token,
    { method: 'GET' },
    'questionList',
    '/subjects',
  )
  if (
    typeof body !== 'object' ||
    body === null ||
    !Array.isArray(body.subjects) ||
    body.subjects.some((subject) => typeof subject !== 'string')
  ) {
    throw new UserFacingError(getUnexpectedResponseMessage('questionList'))
  }
  return [...new Set(body.subjects.map((subject) => subject.trim().toLowerCase()).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right))
}

export async function getQuestions(token, { topic, page = 1, limit = 10 }) {
  const query = new URLSearchParams({ page: String(page), limit: String(limit) })
  if (typeof topic === 'string' && topic.trim()) {
    query.set('topic', topic.trim())
  }
  const body = await requestQuestions(
    token,
    { method: 'GET' },
    'questionBrowse',
    `?${query.toString()}`,
  )

  if (
    typeof body !== 'object' ||
    body === null ||
    !Array.isArray(body.questions) ||
    !Number.isSafeInteger(body.total) ||
    body.total < 0 ||
    !Number.isSafeInteger(body.page) ||
    !Number.isSafeInteger(body.limit)
  ) {
    throw new UserFacingError(getUnexpectedResponseMessage('questionBrowse'))
  }
  return body
}

export async function createQuestion(token, question) {
  return requestQuestions(
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(question),
    },
    'questionCreate',
  )
}
