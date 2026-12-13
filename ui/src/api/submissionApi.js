import { apiConfig, resolveApiEndpoint } from '../config.js'
import {
  getHttpErrorMessage,
  getNetworkErrorMessage,
  getUnexpectedResponseMessage,
  UserFacingError,
} from './userFacingErrors.js'

function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export async function submitQuiz(token, quizId, answers) {
  let response
  try {
    response = await fetch(resolveApiEndpoint(apiConfig, 'submissions'), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ quizId, answers }),
    })
  } catch {
    throw new UserFacingError(getNetworkErrorMessage('quizSubmit'))
  }

  let body
  try {
    body = await response.json()
  } catch {
    throw new UserFacingError(getUnexpectedResponseMessage('quizSubmit'))
  }

  if (!response.ok) {
    throw new UserFacingError(getHttpErrorMessage('quizSubmit', response.status))
  }
  if (
    typeof body !== 'object' ||
    body === null ||
    body.message !== 'Submitted' ||
    typeof body.submittedAt !== 'string'
  ) {
    throw new UserFacingError(getUnexpectedResponseMessage('quizSubmit'))
  }
  return body
}

export async function getStudentSubmission(token, quizId) {
  let response
  try {
    response = await fetch(
      `${resolveApiEndpoint(apiConfig, 'submissions')}/quiz/${encodeURIComponent(quizId)}/mine`,
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    )
  } catch {
    throw new UserFacingError(getNetworkErrorMessage('submissionResult'))
  }

  let body
  try {
    body = await response.json()
  } catch {
    throw new UserFacingError(getUnexpectedResponseMessage('submissionResult'))
  }

  if (!response.ok) {
    throw new UserFacingError(getHttpErrorMessage('submissionResult', response.status))
  }

  const hasScore =
    typeof body === 'object' &&
    body !== null &&
    Object.prototype.hasOwnProperty.call(body, 'score')
  const hasTotal =
    typeof body === 'object' &&
    body !== null &&
    Object.prototype.hasOwnProperty.call(body, 'total')
  const hasPercentage =
    typeof body === 'object' &&
    body !== null &&
    Object.prototype.hasOwnProperty.call(body, 'percentage')
  const hasHistoryScore =
    typeof body === 'object' &&
    body !== null &&
    Object.prototype.hasOwnProperty.call(body, 'historyScore')
  const hasHistoryTotal =
    typeof body === 'object' &&
    body !== null &&
    Object.prototype.hasOwnProperty.call(body, 'historyTotal')
  const hasHistoryPercentage =
    typeof body === 'object' &&
    body !== null &&
    Object.prototype.hasOwnProperty.call(body, 'historyPercentage')
  if (
    typeof body !== 'object' ||
    body === null ||
    body.quizId !== quizId ||
    body.status !== 'submitted' ||
    typeof body.submittedAt !== 'string' ||
    Number.isNaN(Date.parse(body.submittedAt)) ||
    hasScore !== hasTotal ||
    hasScore !== hasPercentage ||
    hasHistoryScore !== hasHistoryTotal ||
    hasHistoryScore !== hasHistoryPercentage ||
    (hasHistoryScore &&
      (!Number.isSafeInteger(body.historyScore) ||
        body.historyScore < 0 ||
        !Number.isSafeInteger(body.historyTotal) ||
        body.historyTotal < 0 ||
        (body.historyPercentage !== null &&
          (!Number.isFinite(body.historyPercentage) ||
            body.historyPercentage < 0 ||
            body.historyPercentage > 100)))) ||
    (hasScore &&
      (!Number.isSafeInteger(body.score) ||
        body.score < 0 ||
        !Number.isSafeInteger(body.total) ||
        body.total < 0 ||
        (body.percentage !== null &&
          (!Number.isFinite(body.percentage) ||
            body.percentage < 0 ||
            body.percentage > 100))))
  ) {
    throw new UserFacingError(getUnexpectedResponseMessage('submissionResult'))
  }
  return body
}

export async function getQuizSubmissions(token, quizId) {
  let response
  try {
    response = await fetch(
      `${resolveApiEndpoint(apiConfig, 'submissions')}/quiz/${encodeURIComponent(quizId)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    )
  } catch {
    throw new UserFacingError(getNetworkErrorMessage('quizProgress'))
  }

  let body
  try {
    body = await response.json()
  } catch {
    throw new UserFacingError(getUnexpectedResponseMessage('quizProgress'))
  }

  if (!response.ok) {
    throw new UserFacingError(getHttpErrorMessage('quizProgress', response.status))
  }
  if (
    typeof body !== 'object' ||
    body === null ||
    body.quizId !== quizId ||
    !isObject(body.summary) ||
    !Array.isArray(body.submissions) ||
    body.submissions.some((submission) =>
      !isObject(submission) ||
      typeof submission.studentEmail !== 'string' ||
      !Number.isSafeInteger(submission.score) ||
      !Number.isSafeInteger(submission.total) ||
      typeof submission.submittedAt !== 'string',
    )
  ) {
    throw new UserFacingError(getUnexpectedResponseMessage('quizProgress'))
  }
  return body
}
