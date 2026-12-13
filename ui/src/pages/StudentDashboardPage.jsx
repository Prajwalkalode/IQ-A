import { useCallback, useEffect, useMemo, useState } from 'react'
import { getStudentAssignments, startQuiz } from '../api/quizApi'
import { getStudentSubmission, submitQuiz } from '../api/submissionApi'
import { getUserFacingMessage } from '../api/userFacingErrors'
import { getRecentResults } from '../utils/studentResults'
import AccountMenu from '../components/AccountMenu'
import Brand from '../components/Brand'
import SiteFooter from '../components/SiteFooter'
import StudentQuizAttempt from '../components/StudentQuizAttempt'
import StudentSubmissionConfirmation from '../components/StudentSubmissionConfirmation'
import StudentDashboardOptions from '../components/StudentDashboardOptions'
import StudentWorkspace from '../components/StudentWorkspace'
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
      const loadedResults = await Promise.all(
        completedAssignments.map((assignment) =>
          getStudentSubmission(token, assignment.quizId),
        ),
      )
      setResults(loadedResults)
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
    if (currentTime === null) return undefined
    const nextExpiration = results.reduce((soonest, result) => {
      const submittedAt = Date.parse(result.submittedAt)
      const expiresAt = submittedAt + 24 * 60 * 60 * 1000
      return expiresAt > currentTime ? Math.min(soonest, expiresAt) : soonest
    }, Number.POSITIVE_INFINITY)
    if (!Number.isFinite(nextExpiration)) return undefined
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
      setAssignmentError(message)
      setResults([])
      setResultsError(message)
      setIsLoadingResults(false)
    } finally {
      setIsLoadingAssignments(false)
    }
  }, [loadResults, token])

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
        if (!active) return
        setAssignments(loadedAssignments)
        await loadResults(
          loadedAssignments.filter((assignment) => assignment.status === 'completed'),
        )
      } catch (error) {
        if (!active) return
        const message = getUserFacingMessage(
          error,
          "We couldn't load your assigned quizzes right now. Please try again.",
        )
        setAssignmentError(message)
        setResultsError(message)
        setIsLoadingResults(false)
      } finally {
        if (active) setIsLoadingAssignments(false)
      }
    }
    loadDashboard()
    return () => {
      active = false
    }
  }, [loadResults, token])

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
    if (!activeAssignment || isSubmitting) return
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
              <p className="eyebrow"><span className="eyebrow-dot" aria-hidden="true" />Your learning space</p>
              <h1 id="dashboard-title">Welcome back, {profile.name}.</h1>
              <p>Your assigned tests and progress are ready here.</p>
            </div>
            <span className="dashboard-welcome-mark" aria-hidden="true">IQ-A</span>
          </section>
        ) : null}

        {activeAssignment ? (
          <StudentQuizAttempt
            assignment={activeAssignment}
            answers={answers}
            isSubmitting={isSubmitting}
            submissionError={submissionError}
            onAnswerChange={(questionId, optionIndex) =>
              setAnswers((current) => ({ ...current, [questionId]: optionIndex }))
            }
            onSubmit={handleSubmit}
            onSaveForLater={returnToAssignments}
          />
        ) : null}

        {submissionResult ? (
          <StudentSubmissionConfirmation
            result={submissionResult}
            onViewResults={viewResults}
          />
        ) : null}

        {!activeAssignment && !submissionResult && !activeSection ? (
          <StudentDashboardOptions
            assignments={assignments}
            isLoadingAssignments={isLoadingAssignments}
            assignmentError={assignmentError}
            isLoadingResults={isLoadingResults}
            resultsError={resultsError}
            recentResults={recentResults}
            onOpenSection={setActiveSection}
            onLoadAssignments={loadAssignments}
            onLoadResults={loadResults}
          />
        ) : null}

        {!activeAssignment && !submissionResult && activeSection ? (
          <StudentWorkspace
            activeSection={activeSection}
            assignments={assignments}
            isLoadingAssignments={isLoadingAssignments}
            assignmentError={assignmentError}
            isStarting={isStarting}
            submissionError={submissionError}
            resultsByQuizId={resultsByQuizId}
            onBack={() => setActiveSection('')}
            onRetryAssignments={loadAssignments}
            onStart={handleStart}
          />
        ) : null}
      </main>
      <SiteFooter />
    </div>
  )
}

export default StudentDashboardPage
