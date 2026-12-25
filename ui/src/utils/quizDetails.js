export function normalizeQuizDetails(details) {
  return {
    quizId: typeof details.quizId === 'string' ? details.quizId.trim().toLowerCase() : '',
    questionCount: Number(details.questionCount),
    topic: typeof details.topic === 'string' ? details.topic.trim().toLowerCase() : '',
    revealScore: details.revealScore === true,
  }
}

export function validateQuizDetails(details) {
  if (
    details.quizId.length < 3 ||
    details.quizId.length > 40 ||
    details.quizId === 'internal' ||
    !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(details.quizId)
  ) {
    return 'Use a unique quiz ID with 3–40 lowercase letters, numbers, and hyphens.'
  }
  if (!Number.isInteger(details.questionCount) || details.questionCount < 1 || details.questionCount > 100) {
    return 'Choose a whole number of questions from 1 to 100.'
  }
  if (!details.topic) {
    return 'Choose a subject for this quiz.'
  }
  return ''
}

export function toggleSelectedQuestion(selectedQuestionIds, questionId, maximum) {
  if (selectedQuestionIds.includes(questionId)) {
    return selectedQuestionIds.filter((selectedId) => selectedId !== questionId)
  }
  if (selectedQuestionIds.length >= maximum) {
    return selectedQuestionIds
  }
  return [...selectedQuestionIds, questionId]
}

export function getInitialQuestionSelection(importedQuestionIds, questionCount, previousSelection) {
  if (Array.isArray(previousSelection)) {
    return previousSelection.slice(0, questionCount)
  }
  return importedQuestionIds.length <= questionCount ? importedQuestionIds : []
}
