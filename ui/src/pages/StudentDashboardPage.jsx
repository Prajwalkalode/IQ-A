import { useCallback, useEffect, useState } from 'react'
import { getStudentAssignments, startQuiz } from '../api/quizApi'
import { submitQuiz } from '../api/submissionApi'
import { getUserFacingMessage } from '../api/userFacingErrors'
import AccountMenu from '../components/AccountMenu'
import Brand from '../components/Brand'
import LoadingSpinner from '../components/LoadingSpinner'
import SiteFooter from '../components/SiteFooter'
import '../styles/dashboard.css'
import '../styles/landing.css'
import '../styles/question-builder.css'
import '../styles/quiz-management.css'

const dashboardSections = [
  {
    number: '02',
    title: 'Test history',
    eyebrow: 'YOUR ACTIVITY',
    description: 'Completed tests are marked in your upcoming tests list.',
    status: 'Your completed tests will appear here.',
  },
  {
    number: '03',
    title: 'Results',
    eyebrow: 'YOUR PROGRESS',
    description: 'Scores are shown after submission when your teacher enables them.',
    status: 'Submit an assigned test to see available results.',
  },
]

function StudentDashboardPage({ profile, token, onLogout }) {
  const [assignments, setAssignments] = useState([])
  const [isLoadingAssignments, setIsLoadingAssignments] = useState(true)
  const [assignmentError, setAssignmentError] = useState('')
  const [activeAssignment, setActiveAssignment] = useState(null)
  const [answers, setAnswers] = useState({})
  const [isStarting, setIsStarting] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submissionError, setSubmissionError] = useState('')
  const [submissionResult, setSubmissionResult] = useState(null)

  const loadAssignments = useCallback(async () => {
    try {
      setAssignments(await getStudentAssignments(token))
    } catch (error) {
      setAssignmentError(
        getUserFacingMessage(error, "We couldn't load your assigned quizzes right now. Please try again."),
      )
    } finally {
      setIsLoadingAssignments(false)
    }
  }, [token])

  useEffect(() => {
    let active = true
    getStudentAssignments(token)
      .then((loadedAssignments) => {
        if (active) {
          setAssignments(loadedAssignments)
        }
      })
      .catch((error) => {
        if (active) {
          setAssignmentError(
            getUserFacingMessage(error, "We couldn't load your assigned quizzes right now. Please try again."),
          )
        }
      })
      .finally(() => {
        if (active) {
          setIsLoadingAssignments(false)
        }
      })

    return () => {
      active = false
    }
  }, [token])

  const handleStart = async (quizId) => {
    setIsStarting(quizId)
    setSubmissionError('')
    setSubmissionResult(null)
    try {
      setActiveAssignment(await startQuiz(token, quizId))
      setAnswers({})
    } catch (error) {
      setSubmissionError(
        getUserFacingMessage(error, "We couldn't start this quiz right now. Please try again."),
      )
    } finally {
      setIsStarting('')
    }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!activeAssignment || isSubmitting) {
      return
    }
    setIsSubmitting(true)
    setSubmissionError('')
    try {
      const submitted = await submitQuiz(
        token,
        activeAssignment.quizId,
        activeAssignment.questions.map(({ questionId }) => ({
          questionId,
          selectedIndex: Object.prototype.hasOwnProperty.call(answers, questionId)
            ? answers[questionId]
            : null,
        })),
      )
      setSubmissionResult(submitted)
      setActiveAssignment(null)
      await loadAssignments()
    } catch (error) {
      setSubmissionError(
        getUserFacingMessage(error, "We couldn't submit this quiz right now. Please try again."),
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  const returnToAssignments = () => {
    setActiveAssignment(null)
    setSubmissionResult(null)
    setSubmissionError('')
  }

  return (
    <div className="page-shell dashboard-shell">
      <header className="dashboard-header">
        <Brand />
        <div className="dashboard-header-actions">
          <span className="dashboard-role-label">Student space</span>
          <AccountMenu profile={profile} onLogout={onLogout} />
        </div>
      </header>

      <main id="top" className="dashboard-main">
        <section className="dashboard-welcome" aria-labelledby="dashboard-title">
          <div>
            <p className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              Your learning space
            </p>
            <h1 id="dashboard-title">Welcome back, {profile.name}.</h1>
            <p>Your assigned tests and progress are ready here.</p>
          </div>
          <span className="dashboard-welcome-mark" aria-hidden="true">
            IQ-A
          </span>
        </section>

        {activeAssignment ? (
          <section className="student-quiz-panel" aria-labelledby="active-quiz-title">
            <div className="student-quiz-heading">
              <div>
                <p className="dashboard-card-eyebrow">ASSIGNED TEST</p>
                <h2 id="active-quiz-title">{activeAssignment.quizId}</h2>
              </div>
              <span>{activeAssignment.questions.length} questions</span>
            </div>
            <form className="student-quiz-form" onSubmit={handleSubmit}>
              {activeAssignment.questions.map((question, questionIndex) => (
                <fieldset className="student-quiz-question" key={question.questionId}>
                  <legend>
                    <span>Question {questionIndex + 1}</span>
                    <strong>{question.text}</strong>
                  </legend>
                  <div className="student-quiz-options">
                    {question.options.map((option, optionIndex) => (
                      <label key={`${question.questionId}-${optionIndex}`}>
                        <input
                          type="radio"
                          name={`answer-${question.questionId}`}
                          checked={answers[question.questionId] === optionIndex}
                          disabled={isSubmitting}
                          onChange={() =>
                            setAnswers((current) => ({
                              ...current,
                              [question.questionId]: optionIndex,
                            }))
                          }
                        />
                        <span>{String.fromCharCode(65 + optionIndex)}. {option}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
              {submissionError ? <p className="question-error" role="alert">{submissionError}</p> : null}
              <div className="quiz-management-actions">
                <button
                  className="button button-primary"
                  type="submit"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? 'Submitting…' : 'Submit test'}
                </button>
                <button
                  className="button button-secondary"
                  type="button"
                  disabled={isSubmitting}
                  onClick={returnToAssignments}
                >
                  Save for later
                </button>
              </div>
            </form>
          </section>
        ) : null}

        {submissionResult ? (
          <section className="student-quiz-panel" role="status">
            <div className="student-quiz-heading">
              <div>
                <p className="dashboard-card-eyebrow">TEST SUBMITTED</p>
                <h2>Your responses have been submitted.</h2>
              </div>
            </div>
            {Number.isFinite(submissionResult.score) &&
            Number.isFinite(submissionResult.total) ? (
              <p className="student-quiz-result">
                Score: {submissionResult.score}/{submissionResult.total}
                {Number.isFinite(submissionResult.percentage)
                  ? ` (${submissionResult.percentage}%)`
                  : ''}
              </p>
            ) : (
              <p>Your teacher has hidden the score for this test.</p>
            )}
            <button
              className="button button-secondary"
              type="button"
              onClick={returnToAssignments}
            >
              Return to assigned tests
            </button>
          </section>
        ) : null}

        {!activeAssignment && !submissionResult ? (
          <section className="dashboard-grid" aria-label="Student tests and progress">
            <article className="dashboard-card dashboard-card-upcoming">
              <div className="dashboard-card-topline">
                <span className="dashboard-card-number">01</span>
                <span className="dashboard-placeholder-tag">Assigned tests</span>
              </div>
              <p className="dashboard-card-eyebrow">NEXT ON YOUR LIST</p>
              <h2>Upcoming tests</h2>
              <p>Tests assigned to you by your teachers appear here.</p>
              {isLoadingAssignments ? (
                <div role="status"><LoadingSpinner label="Loading assigned tests…" /></div>
              ) : null}
              {assignmentError ? (
                <div className="question-feedback question-feedback-error" role="alert">
                  <span>{assignmentError}</span>
                  <button
                    className="question-text-button"
                    type="button"
                    onClick={() => {
                      setIsLoadingAssignments(true)
                      setAssignmentError('')
                      loadAssignments()
                    }}
                  >
                    Try again
                  </button>
                </div>
              ) : null}
              {!isLoadingAssignments && !assignmentError && assignments.length === 0 ? (
                <span className="dashboard-empty-state">No upcoming tests</span>
              ) : null}
              <div className="student-assignment-list">
                {assignments.map((assignment) => (
                  <div className="student-assignment-card" key={assignment.quizId}>
                    <div>
                      <strong>{assignment.quizId}</strong>
                      <small>
                        {assignment.questionCount} questions ·{' '}
                        {assignment.status === 'completed' ? 'Completed' : 'Assigned'}
                      </small>
                    </div>
                    {assignment.status === 'completed' ? (
                      <span className="quiz-management-status">Completed</span>
                    ) : (
                      <button
                        className="button button-primary"
                        type="button"
                        disabled={isStarting !== ''}
                        onClick={() => handleStart(assignment.quizId)}
                      >
                        {isStarting === assignment.quizId ? 'Opening…' : 'Start'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {submissionError ? <p className="question-error" role="alert">{submissionError}</p> : null}
            </article>

            {dashboardSections.map((section) => (
              <article className="dashboard-card" key={section.number}>
                <div className="dashboard-card-topline">
                  <span className="dashboard-card-number">{section.number}</span>
                </div>
                <p className="dashboard-card-eyebrow">{section.eyebrow}</p>
                <h2>{section.title}</h2>
                <p>{section.description}</p>
                <span className="dashboard-empty-state">{section.status}</span>
              </article>
            ))}
          </section>
        ) : null}
      </main>

      <SiteFooter />
    </div>
  )
}

export default StudentDashboardPage
