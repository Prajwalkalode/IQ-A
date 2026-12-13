import { useEffect, useState } from 'react'
import { getQuestionSubjects } from '../api/questionApi'
import { getUserFacingMessage } from '../api/userFacingErrors'
import AccountMenu from '../components/AccountMenu'
import Brand from '../components/Brand'
import LoadingSpinner from '../components/LoadingSpinner'
import SiteFooter from '../components/SiteFooter'
import { normalizeQuizDetails, validateQuizDetails } from '../utils/quizDetails'
import '../styles/dashboard.css'
import '../styles/question-builder.css'

function TeacherQuizDetailsPage({
  profile,
  token,
  initialDraft,
  onLogout,
  onDashboard,
  onNext,
}) {
  const [form, setForm] = useState(() => ({
    quizId: initialDraft?.quizId || '',
    questionCount: initialDraft?.questionCount ? String(initialDraft.questionCount) : '',
    topic: initialDraft?.topic || '',
    revealScore: initialDraft?.revealScore === true,
  }))
  const [subjects, setSubjects] = useState([])
  const [isLoadingSubjects, setIsLoadingSubjects] = useState(true)
  const [subjectsError, setSubjectsError] = useState('')
  const [retrySubjects, setRetrySubjects] = useState(0)
  const [formError, setFormError] = useState('')

  useEffect(() => {
    let active = true
    getQuestionSubjects(token)
      .then((loadedSubjects) => {
        if (active) {
          setSubjects(loadedSubjects)
        }
      })
      .catch((error) => {
        if (active) {
          setSubjectsError(
            getUserFacingMessage(error, "We couldn't load subjects right now. Please try again."),
          )
        }
      })
      .finally(() => {
        if (active) {
          setIsLoadingSubjects(false)
        }
      })

    return () => {
      active = false
    }
  }, [retrySubjects, token])

  const updateForm = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }))
    setFormError('')
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    const details = normalizeQuizDetails(form)
    const error = validateQuizDetails(details)
    if (error) {
      setFormError(error)
      return
    }
    onNext(details)
  }

  const retrySubjectLoad = () => {
    setSubjectsError('')
    setIsLoadingSubjects(true)
    setRetrySubjects((count) => count + 1)
  }

  return (
    <div className="page-shell dashboard-shell">
      <header className="dashboard-header">
        <Brand />
        <div className="dashboard-header-actions">
          <span className="dashboard-role-label">Teacher space</span>
          <AccountMenu profile={profile} onLogout={onLogout} />
        </div>
      </header>

      <main id="top" className="dashboard-main question-builder-main">
        <button className="back-link question-back-link" type="button" onClick={onDashboard}>
          Back to teacher dashboard
        </button>

        <section className="question-builder" aria-labelledby="quiz-details-title">
          <div className="question-builder-heading">
            <p className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              Quiz setup · Step 1
            </p>
            <h1 id="quiz-details-title">Set up your quiz.</h1>
            <p>Choose the quiz details first. You’ll select its questions in the next step.</p>
          </div>

          <form className="question-builder-form" onSubmit={handleSubmit}>
            <label className="question-field">
              <span>Quiz ID</span>
              <input
                type="text"
                value={form.quizId}
                onChange={(event) => updateForm('quizId', event.target.value.toLowerCase())}
                minLength={3}
                maxLength={40}
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                title="Use 3–40 lowercase letters, numbers, and single hyphens."
                placeholder="e.g. biology-midterm"
                autoComplete="off"
                required
              />
            </label>
            <p className="question-helper">
              Use a unique ID with lowercase letters, numbers, and hyphens. The ID is checked when
              the completed quiz is created.
            </p>

            <label className="question-field">
              <span>Number of questions</span>
              <input
                type="number"
                value={form.questionCount}
                onChange={(event) => updateForm('questionCount', event.target.value)}
                min="1"
                max="100"
                step="1"
                required
              />
            </label>

            <label className="question-field">
              <span>Subject</span>
              <select
                value={form.topic}
                onChange={(event) => updateForm('topic', event.target.value)}
                disabled={isLoadingSubjects || subjectsError !== '' || subjects.length === 0}
                required
              >
                <option value="">
                  {isLoadingSubjects
                    ? 'Loading subjects…'
                    : subjects.length
                      ? 'Select a subject'
                      : 'No subjects available'}
                </option>
                {subjects.map((subject) => (
                  <option key={subject} value={subject}>
                    {subject}
                  </option>
                ))}
              </select>
            </label>
            <p className="question-helper">
              Only questions from this subject will be eligible for the quiz.
            </p>

            {isLoadingSubjects ? (
              <p className="question-helper" role="status">
                <LoadingSpinner label="Loading subjects…" />
              </p>
            ) : null}
            {subjectsError ? (
              <div className="question-feedback question-feedback-error" role="alert">
                <span>{subjectsError}</span>
                <button className="question-text-button" type="button" onClick={retrySubjectLoad}>
                  Try again
                </button>
              </div>
            ) : null}
            {!isLoadingSubjects && !subjectsError && subjects.length === 0 ? (
              <p className="question-helper">
                Add questions to the question bank before setting up a quiz.
              </p>
            ) : null}

            <label className="quiz-score-toggle">
              <input
                type="checkbox"
                checked={form.revealScore}
                onChange={(event) => updateForm('revealScore', event.target.checked)}
              />
              <span>
                <strong>Show the score after submission</strong>
                <small>Off by default. You can turn this on for this quiz.</small>
              </span>
            </label>

            {formError ? (
              <p className="question-error" role="alert">
                {formError}
              </p>
            ) : null}

            <button
              className="button button-primary question-submit"
              type="submit"
              disabled={isLoadingSubjects || subjectsError !== '' || subjects.length === 0}
            >
              Next
            </button>
          </form>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}

export default TeacherQuizDetailsPage
