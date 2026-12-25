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

export async function getQuestions(token, {
  topic,
  search,
  tags = [],
  tagMatch = 'any',
  page = 1,
  limit = 10,
}) {
  const query = new URLSearchParams({ page: String(page), limit: String(limit) })
  if (typeof topic === 'string' && topic.trim()) {
    query.set('topic', topic.trim())
  }
  if (typeof search === 'string' && search.trim()) {
    query.set('search', search.trim())
  }
  tags.forEach((tag) => query.append('tags', tag))
  if (tags.length) {
    query.set('tagMatch', tagMatch)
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

export async function getQuestionTags(token, topic) {
  const query = new URLSearchParams()
  if (typeof topic === 'string' && topic.trim()) {
    query.set('topic', topic.trim())
  }
  const queryString = query.toString()
  const body = await requestQuestions(
    token,
    { method: 'GET' },
    'questionBrowse',
    `/tags${queryString ? `?${queryString}` : ''}`,
  )
  if (
    typeof body !== 'object' ||
    body === null ||
    !Array.isArray(body.tags) ||
    body.tags.some((tag) => typeof tag !== 'string')
  ) {
    throw new UserFacingError(getUnexpectedResponseMessage('questionBrowse'))
  }
  return [...new Set(body.tags.map((tag) => tag.trim().toLowerCase()).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right))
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

export async function importQuestions(token, topic, questions) {
  const body = await requestQuestions(
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic, questions }),
    },
    'questionImport',
    '/bulk',
  )
  if (
    typeof body !== 'object' ||
    body === null ||
    !Array.isArray(body.questions) ||
    body.questions.length !== questions.length ||
    body.questions.some((question) => typeof question?._id !== 'string')
  ) {
    throw new UserFacingError(getUnexpectedResponseMessage('questionImport'))
  }
  return body.questions
}

export async function updateQuestionTags(token, questionId, tags) {
  const body = await requestQuestions(
    token,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tags }),
    },
    'questionTagUpdate',
    `/${encodeURIComponent(questionId)}/tags`,
  )
  if (
    typeof body !== 'object' ||
    body === null ||
    body._id !== questionId ||
    !Array.isArray(body.tags)
  ) {
    throw new UserFacingError(getUnexpectedResponseMessage('questionTagUpdate'))
  }
  return body
}
