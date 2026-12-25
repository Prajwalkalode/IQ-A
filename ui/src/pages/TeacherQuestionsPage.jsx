import { useEffect, useState } from 'react'
import {
  getQuestions,
  getQuestionSubjects,
  getQuestionTags,
  updateQuestionTags,
} from '../api/questionApi'
import { getUserFacingMessage } from '../api/userFacingErrors'
import AccountMenu from '../components/AccountMenu'
import Brand from '../components/Brand'
import LoadingSpinner from '../components/LoadingSpinner'
import QuestionSearchFilters from '../components/QuestionSearchFilters'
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
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [availableTags, setAvailableTags] = useState([])
  const [selectedTags, setSelectedTags] = useState([])
  const [tagMatch, setTagMatch] = useState('any')
  const [isLoadingTags, setIsLoadingTags] = useState(false)
  const [tagLoadError, setTagLoadError] = useState('')
  const [tagRetry, setTagRetry] = useState(0)
  const [questionRefresh, setQuestionRefresh] = useState(0)
  const [questionRetry, setQuestionRetry] = useState(0)
  const [tagEditorQuestionId, setTagEditorQuestionId] = useState('')
  const [tagDraft, setTagDraft] = useState('')
  const [tagError, setTagError] = useState('')
  const [savingTags, setSavingTags] = useState(false)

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

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 250)
    return () => clearTimeout(timer)
  }, [search])

  useEffect(() => {
    if (step !== 'questions' || !selectedSubject) {
      return undefined
    }
    let active = true
    getQuestions(token, {
      topic: selectedSubject,
      search: debouncedSearch,
      tags: selectedTags,
      tagMatch,
      page,
      limit: PAGE_SIZE,
    })
      .then((result) => {
        if (active) {
          setQuestions(result.questions)
          setTotal(result.total)
          setPage(result.page)
        }
      })
      .catch((error) => {
        if (active) {
          setQuestionsError(
            getUserFacingMessage(error, "We couldn't load questions right now. Please try again."),
          )
        }
      })
      .finally(() => {
        if (active) setIsLoadingQuestions(false)
      })
    return () => {
      active = false
    }
  }, [debouncedSearch, page, questionRefresh, questionRetry, selectedSubject, selectedTags, step, tagMatch, token])

  useEffect(() => {
    if (step !== 'questions' || !selectedSubject) {
      return undefined
    }
    let active = true
    getQuestionTags(token, selectedSubject)
      .then((tags) => {
        if (active) setAvailableTags(tags)
      })
      .catch((error) => {
        if (active) {
          setTagLoadError(
            getUserFacingMessage(error, "We couldn't load question tags right now. Please try again."),
          )
        }
      })
      .finally(() => {
        if (active) setIsLoadingTags(false)
      })
    return () => {
      active = false
    }
  }, [selectedSubject, step, tagRetry, token])

  const handleViewQuestions = (event) => {
    event.preventDefault()
    if (!selectedSubject) {
      return
    }
    setIsLoadingQuestions(true)
    setIsLoadingTags(true)
    setQuestionsError('')
    setTagLoadError('')
    setStep('questions')
    setPage(1)
  }

  const handleChangeSubject = () => {
    setQuestionsError('')
    setQuestions([])
    setTotal(0)
    setSearch('')
    setSelectedTags([])
    setAvailableTags([])
    setTagEditorQuestionId('')
    setStep('subject')
  }

  const replaceQuestionTags = async (question, nextTags) => {
    setSavingTags(true)
    setTagError('')
    try {
      await updateQuestionTags(token, question._id, nextTags)
      setTagDraft('')
      setQuestions([])
      setTotal(0)
      setIsLoadingQuestions(true)
      setQuestionRefresh((count) => count + 1)
      setIsLoadingTags(true)
      try {
        setAvailableTags(await getQuestionTags(token, selectedSubject))
      } catch (error) {
        setTagLoadError(
          getUserFacingMessage(error, "We couldn't load question tags right now. Please try again."),
        )
      } finally {
        setIsLoadingTags(false)
      }
    } catch (error) {
      setTagError(
        getUserFacingMessage(error, "We couldn't update question tags right now. Please try again."),
      )
    } finally {
      setSavingTags(false)
    }
  }

  const canRemoveTags = (question) =>
    profile?.role === 'admin' ||
    profile?.role === 'org_admin' ||
    (typeof profile?.email === 'string' &&
      profile.email.toLowerCase() === question.createdBy?.toLowerCase())

  const addQuestionTag = (question) => {
    const tag = tagDraft.trim().replace(/\s+/g, ' ').toLowerCase()
    if (!tag) return
    const currentTags = question.tags || []
    if (currentTags.includes(tag)) {
      setTagError('That tag is already on this question.')
      return
    }
    replaceQuestionTags(question, [...currentTags, tag])
  }

  const removeQuestionTag = (question, tag) => {
    replaceQuestionTags(
      question,
      (question.tags || []).filter((existingTag) => existingTag !== tag),
    )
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
              <QuestionSearchFilters
                search={search}
                onSearchChange={(value) => {
                  setSearch(value)
                  setPage(1)
                  setIsLoadingQuestions(true)
                  setQuestions([])
                  setTotal(0)
                  setQuestionsError('')
                }}
                availableTags={availableTags}
                selectedTags={selectedTags}
                onSelectedTagsChange={(value) => {
                  setSelectedTags(value)
                  setPage(1)
                  setIsLoadingQuestions(true)
                  setQuestions([])
                  setTotal(0)
                  setQuestionsError('')
                }}
                tagMatch={tagMatch}
                onTagMatchChange={(value) => {
                  setTagMatch(value)
                  setPage(1)
                  setIsLoadingQuestions(true)
                  setQuestions([])
                  setTotal(0)
                  setQuestionsError('')
                }}
                isLoadingTags={isLoadingTags}
                tagError={tagLoadError}
                onRetryTags={() => {
                  setTagLoadError('')
                  setIsLoadingTags(true)
                  setTagRetry((count) => count + 1)
                }}
              />
              {questionsError ? (
                <div className="question-feedback question-feedback-error" role="alert">
                  <span>{questionsError}</span>
                  <button
                    className="question-text-button"
                    type="button"
                    onClick={() => {
                      setQuestionsError('')
                      setIsLoadingQuestions(true)
                      setQuestionRetry((count) => count + 1)
                    }}
                  >
                    Try again
                  </button>
                </div>
              ) : null}
              {!isLoadingQuestions && !questionsError && questions.length === 0 ? (
                <div className="existing-questions-empty" role="status">
                  <h2>
                    {search || selectedTags.length
                      ? 'No questions match these filters.'
                      : 'No questions for this subject yet.'}
                  </h2>
                  <p>
                    {search || selectedTags.length
                      ? 'Try another search or clear the selected tag filters.'
                      : 'Add a question to this subject and it will appear here.'}
                  </p>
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
                          <th scope="col">Tagging</th>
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
                              <td data-label="Question tags">
                                <button
                                  className="question-text-button"
                                  type="button"
                                  aria-expanded={tagEditorQuestionId === question._id}
                                  onClick={() => {
                                    setTagEditorQuestionId((current) =>
                                      current === question._id ? '' : question._id,
                                    )
                                    setTagDraft('')
                                    setTagError('')
                                  }}
                                >
                                  {tagEditorQuestionId === question._id ? 'Hide tagging' : 'Show tagging'}
                                </button>
                                {tagEditorQuestionId === question._id ? (
                                  <div className="question-tag-editor">
                                    <div className="question-tag-list">
                                      {(question.tags || []).length ? (question.tags || []).map((tag) => (
                                        <span className="question-tag-chip" key={tag}>
                                          {tag}
                                          {canRemoveTags(question) ? (
                                            <button
                                              type="button"
                                              aria-label={`Remove tag ${tag}`}
                                              disabled={savingTags}
                                              onClick={() => removeQuestionTag(question, tag)}
                                            >
                                              Remove
                                            </button>
                                          ) : null}
                                        </span>
                                      )) : (
                                        <span className="question-helper">No tags yet.</span>
                                      )}
                                    </div>
                                    {!canRemoveTags(question) ? (
                                      <p className="question-helper">
                                        Only the question creator or an organization/product admin can remove tags.
                                      </p>
                                    ) : null}
                                    <div className="question-tag-add">
                                      <label className="visually-hidden" htmlFor={`question-tag-${question._id}`}>
                                        Add a tag
                                      </label>
                                      <input
                                        id={`question-tag-${question._id}`}
                                        value={tagDraft}
                                        onChange={(event) => {
                                          setTagDraft(event.target.value)
                                          setTagError('')
                                        }}
                                        placeholder="Add a tag"
                                        maxLength={40}
                                        disabled={savingTags}
                                      />
                                      <button
                                        className="button button-secondary"
                                        type="button"
                                        disabled={savingTags || !tagDraft.trim()}
                                        onClick={() => addQuestionTag(question)}
                                      >
                                        {savingTags ? 'Saving…' : 'Add tag'}
                                      </button>
                                    </div>
                                    {tagError ? <p className="question-error" role="alert">{tagError}</p> : null}
                                  </div>
                                ) : null}
                              </td>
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
                      onClick={() => setPage((current) => current - 1)}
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
                      onClick={() => setPage((current) => current + 1)}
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
