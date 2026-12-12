const messages = {
  signup: {
    network: "We couldn't create your account right now. Please try again.",
    unexpected: "We couldn't create your account right now. Please try again.",
  },
  login: {
    network: "We couldn't sign you in right now. Please try again.",
    unexpected: "We couldn't sign you in right now. Please try again.",
  },
  profile: {
    network: "We couldn't load your profile. Please try again.",
    unexpected: "We couldn't load your profile. Please sign in again.",
  },
  refresh: {
    network: "We couldn't restore your session. Please sign in again.",
    unexpected: "We couldn't restore your session. Please sign in again.",
  },
  logout: {
    network: "We couldn't log you out right now. Please try again.",
    unexpected: "We couldn't log you out right now. Please try again.",
  },
  questionList: {
    network: "We couldn't load subjects right now. Please try again.",
    unexpected: "We couldn't load subjects right now. Please try again.",
  },
  questionCreate: {
    network: "We couldn't save your question right now. Please try again.",
    unexpected: "We couldn't save your question right now. Please try again.",
  },
  questionBrowse: {
    network: "We couldn't load questions right now. Please try again.",
    unexpected: "We couldn't load questions right now. Please try again.",
  },
  quizCreate: {
    network: "We couldn't create your quiz right now. Please try again.",
    unexpected: "We couldn't create your quiz right now. Please try again.",
  },
}

export class UserFacingError extends Error {
  constructor(message, { accountCreated = false } = {}) {
    super(message)
    this.name = 'UserFacingError'
    this.accountCreated = accountCreated
  }
}

export function getHttpErrorMessage(operation, status) {
  if (operation === 'signup') {
    if (status === 400) {
      return 'Please check your name, email, and password and try again.'
    }
    if (status === 409) {
      return 'An account with this email already exists. Sign in instead.'
    }
  }
  if (operation === 'login' && status === 401) {
    return 'Email or password is incorrect.'
  }
  if ((operation === 'profile' || operation === 'refresh') && status === 401) {
    return 'Your session has expired. Please sign in again.'
  }
  if (
    (operation === 'questionList' ||
      operation === 'questionCreate' ||
      operation === 'questionBrowse') &&
    status === 401
  ) {
    return 'Your session has expired. Please sign in again.'
  }
  if (
    (operation === 'questionList' ||
      operation === 'questionCreate' ||
      operation === 'questionBrowse') &&
    status === 403
  ) {
    return 'Your account does not have permission to manage questions.'
  }
  if (operation === 'quizCreate' && status === 401) {
    return 'Your session has expired. Please sign in again.'
  }
  if (operation === 'quizCreate' && status === 403) {
    return 'Your account does not have permission to create quizzes.'
  }
  if (operation === 'quizCreate' && status === 400) {
    return 'Please check the quiz details and selected questions.'
  }
  if (operation === 'quizCreate' && status === 409) {
    return 'That quiz ID is already in use. Choose a different ID.'
  }
  if (operation === 'quizCreate' && status === 422) {
    return 'Some selected questions are unavailable or no longer match the subject.'
  }
  if (operation === 'questionBrowse' && status === 400) {
    return 'We could not load questions for this subject. Please try again.'
  }
  if (operation === 'questionCreate' && status === 400) {
    return 'Please check the question, answers, and correct answer.'
  }

  return messages[operation]?.unexpected ?? 'Something went wrong. Please try again.'
}

export function getNetworkErrorMessage(operation) {
  return messages[operation]?.network ?? 'We could not connect. Please try again.'
}

export function getUnexpectedResponseMessage(operation) {
  return messages[operation]?.unexpected ?? 'Something went wrong. Please try again.'
}

export function getUserFacingMessage(error, fallback) {
  return error instanceof UserFacingError ? error.message : fallback
}
