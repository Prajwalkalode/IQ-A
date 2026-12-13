import { useCallback, useEffect, useMemo, useState } from 'react'
import { getStudentAssignments, startQuiz } from '../api/quizApi'
import { getStudentSubmission, submitQuiz } from '../api/submissionApi'
import { getUserFacingMessage } from '../api/userFacingErrors'
import { getAttemptOutcome, getRecentResults } from '../utils/studentResults'
import AccountMenu from '../components/AccountMenu'
import Brand from '../components/Brand'
import LoadingSpinner from '../components/LoadingSpinner'
import SiteFooter from '../components/SiteFooter'
import '../styles/dashboard.css'
import '../styles/landing.css'
import '../styles/question-builder.css'
import '../styles/quiz-management.css'

function StudentDashboardPage({ profile, token, onLogout }) {
  const [assignments, setAssignments] = useState([])
  const [isLoadingAssignments, setIsLoadingAssignments] = useState(true)
  const [assignmentError, setAssignmentError] = useState('')
  const [results, setResults] = useState([])
  const [isLoadingResults, setIsLoadingResults] = useState(true)
  const [resultsError, setResultsError] = useState('')
  const [currentTime, setCurrentTime] = useState(null)
  const [activeSection, setActiveSection] = useState('')
  const [activeAssignment, setActiveAssignment] = useState(null)
  const [answers, setAnswers] = useState({})
  const [isStarting, setIsStarting] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submissionError, setSubmissionError] = useState('')
  const [submissionResult, setSubmissionResult] = useState(null)

  const loadResults = useCallback(async (completedAssignments) => {
    setIsLoadingResults(true)
    setResultsError('')
    try {
      setResults(
        await Promise.all(
          completedAssignments.map((assignment) =>
            getStudentSubmission(token, assignment.quizId),
          ),
        ),
      )
      setCurrentTime(Date.now())
    } catch (error) {
      setResults([])
      setResultsError(
        getUserFacingMessage(error, "We couldn't load your test results right now. Please try again."),
      )
    } finally {
      setIsLoadingResults(false)
    }
  }, [token])

  useEffect(() => {
    if (currentTime === null) {
      return undefined
    }
    const nextExpiration = results.reduce((soonest, result) => {
      const submittedAt = Date.parse(result.submittedAt)
      const expiresAt = submittedAt + 24 * 60 * 60 * 1000
      return expiresAt > currentTime ? Math.min(soonest, expiresAt) : soonest
    }, Number.POSITIVE_INFINITY)
    if (!Number.isFinite(nextExpiration)) {
      return undefined
    }

    const timer = setTimeout(
      () => setCurrentTime(Date.now()),
      Math.max(0, nextExpiration - currentTime),
    )
    return () => clearTimeout(timer)
  }, [currentTime, results])

  const loadAssignments = useCallback(async () => {
    setIsLoadingAssignments(true)
    setAssignmentError('')
    try {
      const loadedAssignments = await getStudentAssignments(token)
      setAssignments(loadedAssignments)
      await loadResults(
        loadedAssignments.filter((assignment) => assignment.status === 'completed'),
      )
    } catch (error) {
      const message = getUserFacingMessage(
        error,
        "We couldn't load your assigned quizzes right now. Please try again.",
      )
      setAssignmentError(
        message,
      )
      setResults([])
      setResultsError(message)
      setIsLoadingResults(false)
    } finally {
      setIsLoadingAssignments(false)
    }
  }, [loadResults, token])

  const completedAssignments = useMemo(
    () => assignments.filter((assignment) => assignment.status === 'completed'),
    [assignments],
  )
  const resultsByQuizId = useMemo(
    () => new Map(results.map((result) => [result.quizId, result])),
    [results],
  )
  const recentResults = useMemo(
    () => (currentTime === null ? [] : getRecentResults(results, currentTime)),
    [currentTime, results],
  )

  useEffect(() => {
    let active = true
    async function loadDashboard() {
      try {
        const loadedAssignments = await getStudentAssignments(token)
        if (!active) {
          return
        }
        setAssignments(loadedAssignments)

        const completedAssignments = loadedAssignments.filter(
          (assignment) => assignment.status === 'completed',
        )
        try {
          const loadedResults = await Promise.all(
            completedAssignments.map((assignment) =>
              getStudentSubmission(token, assignment.quizId),
            ),
          )
          if (active) {
            setResults(loadedResults)
            setCurrentTime(Date.now())
          }
        } catch (error) {
          if (active) {
            setResults([])
            setResultsError(
              getUserFacingMessage(error, "We couldn't load your test results right now. Please try again."),
            )
          }
        } finally {
          if (active) {
            setIsLoadingResults(false)
          }
        }
      } catch (error) {
        if (active) {
          const message = getUserFacingMessage(
            error,
            "We couldn't load your assigned quizzes right now. Please try again.",
          )
          setAssignmentError(message)
          setResultsError(message)
          setIsLoadingResults(false)
        }
      } finally {
        if (active) {
          setIsLoadingAssignments(false)
        }
      }
    }
    loadDashboard()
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
    setActiveSection('assignments')
  }

  const viewResults = () => {
    setSubmissionResult(null)
    setActiveSection('')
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
        {!activeAssignment && !submissionResult && !activeSection ? (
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
        ) : null}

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
              className="button button-primary"
              type="button"
              onClick={viewResults}
            >
              View results
            </button>
          </section>
        ) : null}

        {!activeAssignment && !submissionResult && !activeSection ? (
          <section className="dashboard-grid" aria-label="Student tests and progress">
            <article className="dashboard-card dashboard-card-upcoming">
              <div className="dashboard-card-topline">
                <span className="dashboard-card-number">01</span>
                <span className="dashboard-placeholder-tag">Assigned tests</span>
              </div>
              <p className="dashboard-card-eyebrow">NEXT ON YOUR LIST</p>
              <h2>Upcoming tests</h2>
              <p>View and start the tests assigned to you.</p>
              <button
                className="button button-primary student-dashboard-action"
                type="button"
                onClick={() => setActiveSection('assignments')}
              >
                Open assigned tests
              </button>
            </article>

            <article className="dashboard-card">
              <div className="dashboard-card-topline">
                <span className="dashboard-card-number">02</span>
                <span className="dashboard-placeholder-tag">Test history</span>
              </div>
              <p className="dashboard-card-eyebrow">YOUR ACTIVITY</p>
              <h2>Test history</h2>
              <p>Review your completed tests and activity.</p>
              <button
                className="button button-primary student-dashboard-action"
                type="button"
                onClick={() => setActiveSection('history')}
              >
                Open test history
              </button>
            </article>

            <article className="dashboard-card dashboard-card-upcoming">
              <div className="dashboard-card-topline">
                <span className="dashboard-card-number">03</span>
                <span className="dashboard-placeholder-tag">Results</span>
              </div>
              <p className="dashboard-card-eyebrow">YOUR PROGRESS</p>
              <h2>Results</h2>
              <p>Recent scores stay here for 24 hours when your teacher chooses to share them.</p>
              <button
                className="button button-secondary"
                type="button"
                disabled={isLoadingResults || isLoadingAssignments}
                onClick={() => loadResults(completedAssignments)}
              >
                {isLoadingResults ? 'Refreshing…' : 'Refresh results'}
              </button>
              {isLoadingResults ? (
                <div role="status"><LoadingSpinner label="Loading your results…" /></div>
              ) : null}
              {resultsError ? (
                <div className="question-feedback question-feedback-error" role="alert">
                  <span>{resultsError}</span>
                  <button
                    className="question-text-button"
                    type="button"
                    onClick={() => loadResults(completedAssignments)}
                  >
                    Try again
                  </button>
                </div>
              ) : null}
              {!isLoadingResults && !resultsError && recentResults.length === 0 ? (
                <span className="dashboard-empty-state">
                  No tests attempted recently.
                </span>
              ) : null}
              <div className="student-results-preview">
                {recentResults.map((result) => (
                  <article className="student-record-row" key={result.quizId}>
                    <div>
                      <strong>{result.quizId}</strong>
                      <small>Submitted {new Date(result.submittedAt).toLocaleString()}</small>
                    </div>
                    {Number.isFinite(result.score) ? (
                      <span className="student-result-score">
                        Score: {result.score}/{result.total}
                        {Number.isFinite(result.percentage)
                          ? ` · ${result.percentage}%`
                          : ''}
                      </span>
                    ) : (
                      <span className="quiz-management-status">Score hidden by teacher</span>
                    )}
                  </article>
                ))}
              </div>
            </article>
          </section>
        ) : null}

        {!activeAssignment && !submissionResult && activeSection ? (
          <section className="student-workspace" aria-labelledby="student-workspace-title">
            <div className="student-workspace-heading">
              <div>
                <p className="dashboard-card-eyebrow">
                  {activeSection === 'assignments' ? 'YOUR TESTS' : 'YOUR ACTIVITY'}
                </p>
                <h2 id="student-workspace-title">
                  {activeSection === 'assignments' ? 'Assigned tests' : 'Test history'}
                </h2>
                <p>
                  {activeSection === 'assignments'
                    ? 'Open a test to begin or continue where you left off.'
                    : 'Your completed tests include outcome, score, and assigning teacher.'}
                </p>
              </div>
              <button
                className="button button-secondary"
                type="button"
                onClick={() => setActiveSection('')}
              >
                Back to dashboard
              </button>
            </div>

            {activeSection === 'assignments' ? (
              <>
                {isLoadingAssignments ? (
                  <div role="status"><LoadingSpinner label="Loading assigned tests…" /></div>
                ) : null}
                {assignmentError ? (
                  <div className="question-feedback question-feedback-error" role="alert">
                    <span>{assignmentError}</span>
                    <button className="question-text-button" type="button" onClick={loadAssignments}>
                      Try again
                    </button>
                  </div>
                ) : null}
                {!isLoadingAssignments &&
                !assignmentError &&
                assignments.every((assignment) => assignment.status === 'completed') ? (
                  <p className="dashboard-empty-state">No upcoming tests</p>
                ) : null}
                {!isLoadingAssignments && !assignmentError &&
                assignments.some((assignment) => assignment.status !== 'completed') ? (
                  <div className="student-table-wrap">
                    <table className="student-table" aria-label="Assigned tests">
                      <thead>
                        <tr>
                          <th scope="col">Test</th>
                          <th scope="col">Questions</th>
                          <th scope="col">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {assignments
                          .filter((assignment) => assignment.status !== 'completed')
                          .map((assignment) => (
                            <tr key={assignment.quizId}>
                              <th scope="row">{assignment.quizId}</th>
                              <td>{assignment.questionCount}</td>
                              <td>
                                <button
                                  className="button button-primary"
                                  type="button"
                                  disabled={isStarting !== ''}
                                  onClick={() => handleStart(assignment.quizId)}
                                >
                                  {isStarting === assignment.quizId ? 'Opening…' : 'Start'}
                                </button>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
                {submissionError ? <p className="question-error" role="alert">{submissionError}</p> : null}
              </>
            ) : null}

            {activeSection === 'history' ? (
              <>
                {isLoadingAssignments ? (
                  <div role="status"><LoadingSpinner label="Loading test history…" /></div>
                ) : null}
                {assignmentError ? (
                  <div className="question-feedback question-feedback-error" role="alert">
                    <span>{assignmentError}</span>
                    <button className="question-text-button" type="button" onClick={loadAssignments}>
                      Try again
                    </button>
                  </div>
                ) : null}
                {!isLoadingAssignments && !assignmentError && completedAssignments.length === 0 ? (
                  <p className="dashboard-empty-state">No completed tests yet</p>
                ) : null}
                {!isLoadingAssignments && !assignmentError && completedAssignments.length > 0 ? (
                  <div className="student-table-wrap">
                    <table className="student-table" aria-label="Test history">
                      <thead>
                        <tr>
                          <th scope="col">Test</th>
                          <th scope="col">Submitted</th>
                          <th scope="col">Status</th>
                          <th scope="col">Passed / Failed</th>
                          <th scope="col">Score</th>
                          <th scope="col">Assigned by</th>
                        </tr>
                      </thead>
                      <tbody>
                        {completedAssignments.map((assignment) => {
                          const result = resultsByQuizId.get(assignment.quizId)
                          return (
                            <tr key={assignment.quizId}>
                              <th scope="row">{assignment.quizId}</th>
                              <td>
                                {result
                                  ? new Date(result.submittedAt).toLocaleString()
                                  : '—'}
                              </td>
                              <td>Completed</td>
                              <td>
                                {getAttemptOutcome(result)}
                              </td>
                              <td>
                                {Number.isSafeInteger(
                                  result?.historyScore ?? result?.score,
                                ) &&
                                Number.isSafeInteger(
                                  result?.historyTotal ?? result?.total,
                                )
                                  ? `${result.historyScore ?? result.score}/${result.historyTotal ?? result.total}${
                                      Number.isFinite(
                                        result.historyPercentage ?? result.percentage,
                                      )
                                        ? ` (${result.historyPercentage ?? result.percentage}%)`
                                        : ''
                                    }`
                                  : 'Hidden'}
                              </td>
                              <td>
                                {[
                                  result?.assignedByName,
                                  assignment.assignedByName,
                                ].find((name) =>
                                  typeof name === 'string' &&
                                  name.trim() &&
                                  !name.includes('@')
                                ) ||
                                  'Unknown teacher'}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </>
            ) : null}
          </section>
        ) : null}
      </main>

      <SiteFooter />
    </div>
  )
}

export default StudentDashboardPage
