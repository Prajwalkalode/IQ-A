import { apiConfig, resolveApiEndpoint } from '../config.js'
import {
  getHttpErrorMessage,
  getNetworkErrorMessage,
  getUnexpectedResponseMessage,
  UserFacingError,
} from './userFacingErrors.js'

export async function createQuiz(token, details, questionIds) {
  let response
  try {
    response = await fetch(`${resolveApiEndpoint(apiConfig, 'quiz')}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        quizId: details.quizId,
        questionCount: details.questionCount,
        topic: details.topic,
        revealScore: details.revealScore,
        questionIds,
      }),
    })
  } catch {
    throw new UserFacingError(getNetworkErrorMessage('quizCreate'))
  }

  let body
  try {
    body = await response.json()
  } catch {
    throw new UserFacingError(getUnexpectedResponseMessage('quizCreate'))
  }

  if (!response.ok) {
    throw new UserFacingError(getHttpErrorMessage('quizCreate', response.status))
  }
  if (
    typeof body !== 'object' ||
    body === null ||
    body.quizId !== details.quizId ||
    !Array.isArray(body.questionIds) ||
    body.questionIds.length !== questionIds.length
  ) {
    throw new UserFacingError(getUnexpectedResponseMessage('quizCreate'))
  }

  return body
}
