import { apiConfig, resolveApiEndpoint } from '../config.js'
import {
  getHttpErrorMessage,
  getNetworkErrorMessage,
  getUnexpectedResponseMessage,
  UserFacingError,
} from './userFacingErrors.js'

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
