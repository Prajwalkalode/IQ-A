import { useEffect, useState } from 'react'
import { getQuestions, getQuestionSubjects } from '../api/questionApi'
import { getUserFacingMessage } from '../api/userFacingErrors'
import AccountMenu from '../components/AccountMenu'
import Brand from '../components/Brand'
import LoadingSpinner from '../components/LoadingSpinner'
import SiteFooter from '../components/SiteFooter'
import '../styles/dashboard.css'
import '../styles/question-builder.css'

const PAGE_SIZE = 10

function formatCreatedAt(value) {
  if (typeof value !== 'string') {
    return '—'
  }
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString()
}

function getCreatorName(question, profile) {
  if (typeof question.createdByName === 'string' && question.createdByName.trim()) {
    return question.createdByName.trim()
  }
  if (
    typeof question.createdBy === 'string' &&
    typeof profile?.email === 'string' &&
    question.createdBy.toLowerCase() === profile.email.toLowerCase()
  ) {
    if (typeof profile.name === 'string' && profile.name.trim()) {
      return profile.name.trim()
    }
  }
  return 'Name unavailable'
}

function TeacherQuestionsPage({ profile, token, onLogout, onDashboard }) {
  const [subjects, setSubjects] = useState([])
  const [selectedSubject, setSelectedSubject] = useState('')
  const [isLoadingSubjects, setIsLoadingSubjects] = useState(true)
  const [subjectsError, setSubjectsError] = useState('')
  const [retrySubjects, setRetrySubjects] = useState(0)
  const [step, setStep] = useState('subject')
  const [questions, setQuestions] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [isLoadingQuestions, setIsLoadingQuestions] = useState(false)
  const [questionsError, setQuestionsError] = useState('')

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

  const loadQuestions = async (topic, requestedPage) => {
    setIsLoadingQuestions(true)
    setQuestionsError('')
    setQuestions([])
    setPage(requestedPage)

    try {
      const result = await getQuestions(token, {
        topic,
        page: requestedPage,
        limit: PAGE_SIZE,
      })
      setQuestions(result.questions)
      setTotal(result.total)
      setPage(result.page)
    } catch (error) {
      setQuestionsError(
        getUserFacingMessage(error, "We couldn't load questions right now. Please try again."),
      )
    } finally {
      setIsLoadingQuestions(false)
    }
  }

  const handleViewQuestions = async (event) => {
    event.preventDefault()
    if (!selectedSubject) {
      return
    }
    setStep('questions')
    setPage(1)
    await loadQuestions(selectedSubject, 1)
  }

  const handleChangeSubject = () => {
    setQuestionsError('')
    setQuestions([])
    setTotal(0)
    setStep('subject')
  }

  const retrySubjectLoad = () => {
    setSubjectsError('')
    setIsLoadingSubjects(true)
    setRetrySubjects((count) => count + 1)
  }

  const firstQuestionNumber = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1
  const lastQuestionNumber = Math.min(page * PAGE_SIZE, total)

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

        <section className="question-builder" aria-labelledby="questions-title">
          <div className="question-builder-heading">
            <p className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              Your question bank
            </p>
            <h1 id="questions-title">
              {step === 'subject' ? 'Choose a subject.' : 'Existing questions.'}
            </h1>
            <p>
              {step === 'subject'
                ? 'Select a subject to browse its saved questions.'
                : `Questions saved under ${selectedSubject}.`}
            </p>
          </div>

          {step === 'subject' ? (
            <form className="question-builder-form" onSubmit={handleViewQuestions}>
              <label className="question-field">
                <span>Subject</span>
                <select
                  value={selectedSubject}
                  onChange={(event) => setSelectedSubject(event.target.value)}
                  disabled={isLoadingSubjects || subjects.length === 0}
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

              {isLoadingSubjects ? (
                <p className="question-helper" role="status">
                  <LoadingSpinner label="Loading subjects…" />
                </p>
              ) : null}
              {subjectsError ? (
                <div className="question-feedback question-feedback-error" role="alert">
                  <span>{subjectsError}</span>
                  <button
                    className="question-text-button"
                    type="button"
                    onClick={retrySubjectLoad}
                  >
                    Try again
                  </button>
                </div>
              ) : null}
              {!isLoadingSubjects && !subjectsError && subjects.length === 0 ? (
                <p className="question-helper">
                  Subjects appear here after questions have been added to the question bank.
                </p>
              ) : null}

              <button
                className="button button-primary question-submit"
                type="submit"
                disabled={isLoadingSubjects || !selectedSubject}
              >
                View questions
              </button>
            </form>
          ) : (
            <div className="existing-questions">
              <div className="existing-questions-toolbar">
                <div className="question-selected-subject">
                  <span>Subject</span>
                  <strong>{selectedSubject}</strong>
                </div>
                <button className="question-text-button" type="button" onClick={handleChangeSubject}>
                  Change subject
                </button>
              </div>

              {isLoadingQuestions ? (
                <div className="existing-questions-loading" role="status">
                  <LoadingSpinner label="Loading questions…" />
                </div>
              ) : null}
              {questionsError ? (
                <div className="question-feedback question-feedback-error" role="alert">
                  <span>{questionsError}</span>
                  <button
                    className="question-text-button"
                    type="button"
                    onClick={() => loadQuestions(selectedSubject, page)}
                  >
                    Try again
                  </button>
                </div>
              ) : null}
              {!isLoadingQuestions && !questionsError && questions.length === 0 ? (
                <div className="existing-questions-empty" role="status">
                  <h2>No questions for this subject yet.</h2>
                  <p>Add a question to this subject and it will appear here.</p>
                </div>
              ) : null}

              {questions.length > 0 ? (
                <>
                  <p className="existing-questions-count" aria-live="polite">
                    Showing {firstQuestionNumber}–{lastQuestionNumber} of {total} questions
                  </p>
                  <div className="existing-questions-table-wrap">
                    <table className="existing-questions-table">
                      <caption className="visually-hidden">
                        Questions for {selectedSubject}
                      </caption>
                      <thead>
                        <tr>
                          <th scope="col">Question</th>
                          <th scope="col">Answer choices</th>
                          <th scope="col">Correct answer</th>
                          <th scope="col">Added by</th>
                          <th scope="col">Added</th>
                        </tr>
                      </thead>
                      <tbody>
                        {questions.map((question, index) => {
                          const options = Array.isArray(question.options) ? question.options : []
                          const correctAnswer = options[question.correctIndex]
                          const correctAnswerLabel =
                            typeof correctAnswer === 'string' &&
                            Number.isInteger(question.correctIndex) &&
                            question.correctIndex >= 0
                              ? `${String.fromCharCode(65 + question.correctIndex)}. ${correctAnswer}`
                              : typeof correctAnswer === 'string'
                                ? correctAnswer
                                : '—'
                          return (
                            <tr key={question._id ?? `${page}-${index}`}>
                              <td data-label="Question">{question.text}</td>
                              <td data-label="Answer choices">
                                <ol className="existing-question-options">
                                  {options.map((option, optionIndex) => (
                                    <li key={`${question._id ?? index}-${optionIndex}`}>
                                      <span>{String.fromCharCode(65 + optionIndex)}.</span>
                                      {option}
                                    </li>
                                  ))}
                                </ol>
                              </td>
                              <td data-label="Correct answer">
                                <strong>{correctAnswerLabel}</strong>
                              </td>
                              <td data-label="Added by">{getCreatorName(question, profile)}</td>
                              <td data-label="Added">{formatCreatedAt(question.createdAt)}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>

                  <nav className="existing-questions-pagination" aria-label="Question pages">
                    <button
                      className="button button-secondary"
                      type="button"
                      disabled={isLoadingQuestions || page <= 1}
                      onClick={() => loadQuestions(selectedSubject, page - 1)}
                    >
                      Previous
                    </button>
                    <span>
                      Page {page} of {Math.max(1, Math.ceil(total / PAGE_SIZE))}
                    </span>
                    <button
                      className="button button-secondary"
                      type="button"
                      disabled={isLoadingQuestions || page * PAGE_SIZE >= total}
                      onClick={() => loadQuestions(selectedSubject, page + 1)}
                    >
                      Next
                    </button>
                  </nav>
                </>
              ) : null}
            </div>
          )}
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}

export default TeacherQuestionsPage
