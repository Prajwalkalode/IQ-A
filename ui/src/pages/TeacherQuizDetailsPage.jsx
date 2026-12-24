import { useEffect, useState } from 'react'
import { getQuestionSubjects, importQuestions } from '../api/questionApi'
import { getUserFacingMessage } from '../api/userFacingErrors'
import AccountMenu from '../components/AccountMenu'
import Brand from '../components/Brand'
import LoadingSpinner from '../components/LoadingSpinner'
import SiteFooter from '../components/SiteFooter'
import { normalizeQuizDetails, validateQuizDetails } from '../utils/quizDetails'
import {
  createQuestionCsvTemplate,
  MAX_QUESTION_CSV_BYTES,
  parseQuestionCsv,
} from '../utils/questionCsv'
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
  const [csvQuestions, setCsvQuestions] = useState(null)
  const [csvErrors, setCsvErrors] = useState([])
  const [importError, setImportError] = useState('')
  const [isImporting, setIsImporting] = useState(false)
  const existingImportedIds = Array.isArray(initialDraft?.importedQuestionIds)
    ? initialDraft.importedQuestionIds
    : []
  const hasImportedQuestions = csvQuestions !== null || existingImportedIds.length > 0
  const importedQuestionCount = csvQuestions?.length ?? existingImportedIds.length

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
    setImportError('')
  }

  const downloadTemplate = () => {
    const blob = new Blob([createQuestionCsvTemplate()], {
      type: 'text/csv;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'iq-a-question-template.csv'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  const handleCsvUpload = async (event) => {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file) return

    setCsvQuestions(null)
    setCsvErrors([])
    setImportError('')
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setCsvErrors([{ row: 1, field: 'File', message: 'Choose a .csv file.' }])
      input.value = ''
      return
    }
    if (file.size > MAX_QUESTION_CSV_BYTES) {
      setCsvErrors([{ row: 1, field: 'File', message: 'The CSV file must be 1 MB or smaller.' }])
      input.value = ''
      return
    }

    try {
      const result = parseQuestionCsv(await file.text())
      if (result.errors.length) {
        setCsvErrors(result.errors)
      } else {
        setCsvQuestions(result.questions)
        setForm((current) => ({
          ...current,
          questionCount: String(result.questions.length),
        }))
      }
    } catch {
      setCsvErrors([{
        row: 1,
        field: 'File',
        message: 'The CSV file could not be read. Save it as UTF-8 CSV and try again.',
      }])
    } finally {
      input.value = ''
    }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!hasImportedQuestions || isImporting) return
    const details = normalizeQuizDetails(form)
    const error = validateQuizDetails(details)
    if (error) {
      setFormError(error)
      return
    }

    setIsImporting(true)
    setImportError('')
    try {
      const importedIds = csvQuestions
        ? (await importQuestions(token, details.topic, csvQuestions)).map(({ _id }) => _id)
        : existingImportedIds
      await onNext(details, importedIds)
    } catch (importFailure) {
      setImportError(
        getUserFacingMessage(
          importFailure,
          "We couldn't import these questions right now. Please try again.",
        ),
      )
    } finally {
      setIsImporting(false)
    }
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
        <button
          className="back-link question-back-link"
          type="button"
          onClick={onDashboard}
          disabled={isImporting}
        >
          Back to teacher dashboard
        </button>

        <section className="question-builder" aria-labelledby="quiz-details-title">
          <div className="question-builder-heading">
            {hasImportedQuestions ? (
              <p className="eyebrow">
                <span className="eyebrow-dot" aria-hidden="true" />
                Quiz setup · Step 1
              </p>
            ) : null}
            {!hasImportedQuestions ? (
              <p className="eyebrow">
                <span className="eyebrow-dot" aria-hidden="true" />
                Create a quiz
              </p>
            ) : null}
            <h1 id="quiz-details-title">
              {hasImportedQuestions ? 'Set up your quiz.' : 'Start with your questions.'}
            </h1>
            <p>
              {hasImportedQuestions
                ? 'Your CSV passed validation. Now enter the quiz details before selecting questions.'
                : 'Download the CSV template, fill in your questions, then upload it to continue.'}
            </p>
          </div>

          {!hasImportedQuestions ? (
            <div className="question-csv-start">
              <div className="question-csv-actions">
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={downloadTemplate}
                >
                  Download CSV template
                </button>
                <label className="question-field">
                  <span>Upload completed CSV</span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleCsvUpload}
                    disabled={isImporting}
                  />
                </label>
              </div>
              <p className="question-helper">
                The template has 10 numbered rows. Add or remove rows as needed, keep question
                numbers sequential, and upload no more than 100 questions (1 MB). Tags are optional
                and comma-separated in one CSV cell.
              </p>
            </div>
          ) : (
            <p className="question-feedback question-feedback-success" role="status">
              {csvQuestions
                ? `CSV validated: ${importedQuestionCount} questions ready to add to your question bank.`
                : `${importedQuestionCount} questions are already imported in your question bank.`}
            </p>
          )}

          {csvErrors.length > 0 ? (
            <div className="question-csv-modal-backdrop">
              <section
                className="question-csv-error-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="question-csv-error-title"
              >
                <div className="question-csv-error-heading">
                  <h2 id="question-csv-error-title">Please correct the CSV</h2>
                  <button
                    className="question-text-button"
                    type="button"
                    onClick={() => setCsvErrors([])}
                  >
                    Close
                  </button>
                </div>
                <p>Nothing was imported. Fix these fields and upload the CSV again.</p>
                <ul>
                  {csvErrors.map((csvError, index) => (
                    <li key={`${csvError.row}-${csvError.field}-${index}`}>
                      Row {csvError.row} · {csvError.field}: {csvError.message}
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          ) : null}

          {hasImportedQuestions ? (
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
                <span>Number of questions in the quiz</span>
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
              <p className="question-helper">
                {Number(form.questionCount) < importedQuestionCount
                  ? `You imported ${importedQuestionCount} questions. Choose which ${form.questionCount || 'selected'} to use in the next step.`
                  : Number(form.questionCount) > importedQuestionCount
                    ? `You imported ${importedQuestionCount} questions. Add more from your question bank in the next step.`
                    : 'All imported questions will be selected initially; you can change the selection in the next step.'}
              </p>

              <label className="question-field">
                <span>Subject</span>
                <input
                  type="text"
                  list="quiz-subject-suggestions"
                  value={form.topic}
                  onChange={(event) => updateForm('topic', event.target.value)}
                  disabled={existingImportedIds.length > 0}
                  maxLength={100}
                  placeholder="e.g. Biology"
                  autoComplete="off"
                  required
                />
                <datalist id="quiz-subject-suggestions">
                  {subjects.map((subject) => (
                    <option key={subject} value={subject} />
                  ))}
                </datalist>
              </label>
              <p className="question-helper">
                {existingImportedIds.length
                  ? 'This subject is fixed because the imported questions are already saved in the question bank.'
                  : 'Choose an existing subject or enter a new one. The uploaded questions will be saved under this subject.'}
              </p>

              {isLoadingSubjects ? (
                <p className="question-helper" role="status">
                  <LoadingSpinner label="Loading subject suggestions…" />
                </p>
              ) : null}
              {subjectsError ? (
                <div className="question-feedback question-feedback-error" role="alert">
                  <span>{subjectsError} You can still enter a subject manually.</span>
                  <button className="question-text-button" type="button" onClick={retrySubjectLoad}>
                    Try again
                  </button>
                </div>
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
              {importError ? (
                <p className="question-error" role="alert">
                  {importError}
                </p>
              ) : null}

              <button
                className="button button-primary question-submit"
                type="submit"
                disabled={isImporting}
              >
                {isImporting ? 'Importing questions…' : 'Next'}
              </button>
            </form>
          ) : null}
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}

export default TeacherQuizDetailsPage
