import { apiConfig, resolveApiEndpoint } from '../config.js'
import {
  getHttpErrorMessage,
  getNetworkErrorMessage,
  getUnexpectedResponseMessage,
  UserFacingError,
} from './userFacingErrors.js'

async function requestQuiz(token, path, operation, { method = 'GET', body } = {}) {
  let response
  try {
    response = await fetch(`${resolveApiEndpoint(apiConfig, 'quiz')}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
  } catch {
    throw new UserFacingError(getNetworkErrorMessage(operation))
  }

  let responseBody
  try {
    responseBody = await response.json()
  } catch {
    throw new UserFacingError(getUnexpectedResponseMessage(operation))
  }

  if (!response.ok) {
    throw new UserFacingError(getHttpErrorMessage(operation, response.status))
  }
  return responseBody
}

function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export async function createQuiz(token, details, questionIds) {
  const body = await requestQuiz(
    token,
    '',
    'quizCreate',
    {
      method: 'POST',
      body: {
        quizId: details.quizId,
        questionCount: details.questionCount,
        topic: details.topic,
        revealScore: details.revealScore,
        questionIds,
      },
    },
  )

  if (
    !isObject(body) ||
    body.quizId !== details.quizId ||
    !Array.isArray(body.questionIds) ||
    body.questionIds.length !== questionIds.length
  ) {
    throw new UserFacingError(getUnexpectedResponseMessage('quizCreate'))
  }

  return body
}

export async function getTeacherQuizzes(token) {
  const quizzes = await requestQuiz(token, '', 'quizList')
  if (
    !Array.isArray(quizzes) ||
    quizzes.some(
      (quiz) =>
        !isObject(quiz) ||
        typeof quiz.quizId !== 'string' ||
        !Number.isSafeInteger(quiz.questionCount) ||
        typeof quiz.isActive !== 'boolean',
    )
  ) {
    throw new UserFacingError(getUnexpectedResponseMessage('quizList'))
  }
  return quizzes
}

export async function updateQuiz(token, quizId, updates) {
  const quiz = await requestQuiz(
    token,
    `/${encodeURIComponent(quizId)}`,
    'quizUpdate',
    { method: 'PATCH', body: updates },
  )
  if (!isObject(quiz) || quiz.quizId !== quizId) {
    throw new UserFacingError(getUnexpectedResponseMessage('quizUpdate'))
  }
  return quiz
}

export async function assignQuiz(token, quizId, studentEmails, groupIds = []) {
  const targets = {
    ...(studentEmails.length ? { studentEmails } : {}),
    ...(groupIds.length ? { groupIds } : {}),
  }
  const result = await requestQuiz(
    token,
    `/${encodeURIComponent(quizId)}/assign`,
    'quizAssign',
    { method: 'POST', body: targets },
  )
  if (
    !isObject(result) ||
    result.quizId !== quizId ||
    !Array.isArray(result.assigned) ||
    !Array.isArray(result.alreadyAssigned)
  ) {
    throw new UserFacingError(getUnexpectedResponseMessage('quizAssign'))
  }
  return result
}

export async function getStudentAssignments(token) {
  const assignments = await requestQuiz(
    token,
    '/assignments/mine',
    'studentAssignments',
  )
  if (
    !Array.isArray(assignments) ||
    assignments.some(
      (assignment) =>
        !isObject(assignment) ||
        typeof assignment.quizId !== 'string' ||
        !Number.isSafeInteger(assignment.questionCount) ||
        !['assigned', 'completed'].includes(assignment.status) ||
        (assignment.assignedByName !== undefined &&
          typeof assignment.assignedByName !== 'string'),
    )
  ) {
    throw new UserFacingError(getUnexpectedResponseMessage('studentAssignments'))
  }
  return assignments
}

export async function startQuiz(token, quizId) {
  const assignment = await requestQuiz(
    token,
    `/${encodeURIComponent(quizId)}/start`,
    'quizStart',
    { method: 'POST' },
  )
  if (
    !isObject(assignment) ||
    assignment.quizId !== quizId ||
    !Array.isArray(assignment.questions) ||
    assignment.questions.some(
      (question) =>
        !isObject(question) ||
        typeof question.questionId !== 'string' ||
        typeof question.text !== 'string' ||
        !Array.isArray(question.options) ||
        question.options.some((option) => typeof option !== 'string'),
    )
  ) {
    throw new UserFacingError(getUnexpectedResponseMessage('quizStart'))
  }
  return assignment
}
