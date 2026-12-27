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
  passwordChange: {
    network: "We couldn't change your password right now. Please try again.",
    unexpected: "We couldn't change your password right now. Please try again.",
  },
  questionList: {
    network: "We couldn't load subjects right now. Please try again.",
    unexpected: "We couldn't load subjects right now. Please try again.",
  },
  questionCreate: {
    network: "We couldn't save your question right now. Please try again.",
    unexpected: "We couldn't save your question right now. Please try again.",
  },
  questionImport: {
    network: "We couldn't import these questions right now. Please try again.",
    unexpected: "We couldn't import these questions right now. Please try again.",
  },
  questionBrowse: {
    network: "We couldn't load questions right now. Please try again.",
    unexpected: "We couldn't load questions right now. Please try again.",
  },
  questionTagUpdate: {
    network: "We couldn't update question tags right now. Please try again.",
    unexpected: "We couldn't update question tags right now. Please try again.",
  },
  studentList: {
    network: "We couldn't load the student list right now. Please try again.",
    unexpected: "We couldn't load the student list right now. Please try again.",
  },
  quizCreate: {
    network: "We couldn't create your quiz right now. Please try again.",
    unexpected: "We couldn't create your quiz right now. Please try again.",
  },
  quizList: {
    network: "We couldn't load your quizzes right now. Please try again.",
    unexpected: "We couldn't load your quizzes right now. Please try again.",
  },
  quizUpdate: {
    network: "We couldn't update this quiz right now. Please try again.",
    unexpected: "We couldn't update this quiz right now. Please try again.",
  },
  quizAssign: {
    network: "We couldn't assign this quiz right now. Please try again.",
    unexpected: "We couldn't assign this quiz right now. Please try again.",
  },
  studentAssignments: {
    network: "We couldn't load your assigned quizzes right now. Please try again.",
    unexpected: "We couldn't load your assigned quizzes right now. Please try again.",
  },
  quizStart: {
    network: "We couldn't start this quiz right now. Please try again.",
    unexpected: "We couldn't start this quiz right now. Please try again.",
  },
  quizSubmit: {
    network: "We couldn't submit this quiz right now. Please try again.",
    unexpected: "We couldn't submit this quiz right now. Please try again.",
  },
  submissionResult: {
    network: "We couldn't load your test results right now. Please try again.",
    unexpected: "We couldn't load your test results right now. Please try again.",
  },
  organizationAdmin: {
    network: "We couldn't connect to organization administration. Please try again.",
    unexpected: "We couldn't complete organization administration. Please try again.",
  },
  organizationAccountAvailability: {
    network: "We couldn't check this email right now. Please try again.",
    unexpected: "We couldn't check this email right now. Please try again.",
  },
  organizationGroups: {
    network: "We couldn't connect to student group management. Please try again.",
    unexpected: "We couldn't complete that group change. Please try again.",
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
  if (operation === 'organizationAccountAvailability' && status === 401) {
    return 'Your session has expired. Please sign in again.'
  }
  if (operation === 'organizationAccountAvailability' && status === 403) {
    return 'You are not allowed to manage this account type.'
  }
  if (operation === 'organizationAccountAvailability' && status === 400) {
    return 'Enter a valid email address for this organization.'
  }
  if (operation === 'organizationAdmin' && status === 401) {
    return 'Your session has expired. Please sign in again.'
  }
  if (operation === 'organizationAdmin' && status === 403) {
    return 'Only product admins can manage organizations and organization admins.'
  }
  if (operation === 'organizationAdmin' && status === 409) {
    return 'This organization or account already exists, or the organization cannot be deleted while linked accounts remain.'
  }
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
  if (operation === 'passwordChange' && status === 401) {
    return 'The current password or session is invalid. Please try again.'
  }
  if (operation === 'passwordChange' && status === 400) {
    return 'Choose a new password with at least 8 characters that differs from your current password.'
  }
  if ((operation === 'profile' || operation === 'refresh') && status === 401) {
    return 'Your session has expired. Please sign in again.'
  }
  if (
    (operation === 'questionList' ||
      operation === 'questionCreate' ||
      operation === 'questionImport' ||
      operation === 'questionBrowse' ||
      operation === 'questionTagUpdate') &&
    status === 401
  ) {
    return 'Your session has expired. Please sign in again.'
  }
  if (operation === 'studentList' && status === 401) {
    return 'Your session has expired. Please sign in again.'
  }
  if (operation === 'studentList' && status === 403) {
    return 'Your account does not have permission to view students.'
  }
  if (
    (operation === 'questionList' ||
      operation === 'questionCreate' ||
      operation === 'questionImport' ||
      operation === 'questionBrowse' ||
      operation === 'questionTagUpdate') &&
    status === 403
  ) {
    if (operation === 'questionTagUpdate') {
      return 'Only the question creator or an organization admin can remove its tags.'
    }
    return 'Your account does not have permission to manage questions.'
  }
  if (operation === 'questionImport' && status === 409) {
    return "The questions couldn't be imported as a batch. Please try again.";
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
  if (
    ['quizList', 'quizUpdate', 'quizAssign', 'studentAssignments', 'quizStart', 'quizSubmit', 'submissionResult'].includes(operation) &&
    status === 401
  ) {
    return 'Your session has expired. Please sign in again.'
  }
  if (
    ['quizList', 'quizUpdate', 'quizAssign'].includes(operation) &&
    status === 403
  ) {
    return 'Your account does not have permission to manage this quiz.'
  }
  if (operation === 'quizAssign' && status === 409) {
    return 'This quiz is inactive or its questions are unavailable.'
  }
  if (operation === 'quizUpdate' && status === 422) {
    return 'Selected questions are unavailable or no longer match the subject.'
  }
  if (operation === 'quizStart' && status === 403) {
    return 'This quiz is not currently active.'
  }
  if (operation === 'quizStart' && status === 409) {
    return 'This quiz has already been completed or is no longer available.'
  }
  if (operation === 'quizSubmit' && status === 409) {
    return 'This quiz has already been submitted.'
  }
  if (operation === 'questionBrowse' && status === 400) {
    return 'We could not load questions for this subject. Please try again.'
  }
  if (operation === 'questionTagUpdate' && status === 409) {
    return 'This question changed while you were editing its tags. Reload it and try again.'
  }
  if (operation === 'questionTagUpdate' && status === 400) {
    return 'Use up to 10 distinct tags, with each tag no longer than 40 characters.'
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
