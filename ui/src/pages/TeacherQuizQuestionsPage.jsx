import { useEffect, useState } from 'react'
import { createQuiz } from '../api/quizApi'
import { getQuestions, getQuestionTags } from '../api/questionApi'
import { getUserFacingMessage } from '../api/userFacingErrors'
import AccountMenu from '../components/AccountMenu'
import Brand from '../components/Brand'
import LoadingSpinner from '../components/LoadingSpinner'
import QuestionSearchFilters from '../components/QuestionSearchFilters'
import SiteFooter from '../components/SiteFooter'
import { toggleSelectedQuestion } from '../utils/quizDetails'
import '../styles/dashboard.css'
import '../styles/question-builder.css'

const PAGE_SIZE = 10

function TeacherQuizQuestionsPage({
  profile,
  token,
  draft,
  initialSelectedIds,
  onLogout,
  onComplete,
  onBackToDetails,
  onSelectionChange,
}) {
  const [questions, setQuestions] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [selectedQuestionIds, setSelectedQuestionIds] = useState(initialSelectedIds)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [retryCount, setRetryCount] = useState(0)
  const [isCreating, setIsCreating] = useState(false)
  const [createError, setCreateError] = useState('')
  const [createdQuiz, setCreatedQuiz] = useState(null)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [availableTags, setAvailableTags] = useState([])
  const [selectedTags, setSelectedTags] = useState([])
  const [tagMatch, setTagMatch] = useState('any')
  const [isLoadingTags, setIsLoadingTags] = useState(true)
  const [tagLoadError, setTagLoadError] = useState('')
  const [tagRetryCount, setTagRetryCount] = useState(0)

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 250)
    return () => clearTimeout(timer)
  }, [search])

  useEffect(() => {
    let active = true

    getQuestions(token, {
      topic: draft.topic,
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
          setLoadError(
            getUserFacingMessage(error, "We couldn't load questions right now. Please try again."),
          )
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [debouncedSearch, draft.topic, page, retryCount, selectedTags, tagMatch, token])

  useEffect(() => {
    let active = true
    getQuestionTags(token, draft.topic)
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
  }, [draft.topic, tagRetryCount, token])

  const handleToggleQuestion = (questionId) => {
    const updatedIds = toggleSelectedQuestion(
      selectedQuestionIds,
      questionId,
      draft.questionCount,
    )
    setSelectedQuestionIds(updatedIds)
    onSelectionChange(updatedIds)
    setCreateError('')
  }

  const changePage = (nextPage) => {
    setIsLoading(true)
    setLoadError('')
    setQuestions([])
    setPage(nextPage)
  }

  const retryQuestions = () => {
    setIsLoading(true)
    setLoadError('')
    setRetryCount((count) => count + 1)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (selectedQuestionIds.length !== draft.questionCount || isCreating) {
      return
    }

    setIsCreating(true)
    setCreateError('')
    try {
      setCreatedQuiz(await createQuiz(token, draft, selectedQuestionIds))
    } catch (error) {
      setCreateError(
        getUserFacingMessage(error, "We couldn't create your quiz right now. Please try again."),
      )
    } finally {
      setIsCreating(false)
    }
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))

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
        {createdQuiz ? (
          <section className="question-builder" aria-labelledby="quiz-created-title">
            <div className="question-builder-heading">
              <h1 id="quiz-created-title">Quiz created successfully.</h1>
              <p>
                <strong>{createdQuiz.quizId}</strong> is active with {createdQuiz.questionCount}{' '}
                selected questions.
              </p>
            </div>
            <button
              className="button button-primary question-submit"
              type="button"
              onClick={onComplete}
            >
              Return to teacher dashboard
            </button>
          </section>
        ) : (
          <>
            <button
              className="back-link question-back-link"
              type="button"
              onClick={onBackToDetails}
              disabled={isCreating}
            >
              Back to quiz details
            </button>

            <section className="question-builder" aria-labelledby="quiz-questions-title">
              <div className="question-builder-heading quiz-question-selection-heading">
                <h1 id="quiz-questions-title">Please select questions for {draft.quizId}</h1>
                <p className="quiz-selection-count" aria-live="polite">
                  Questions selected: {selectedQuestionIds.length}/{draft.questionCount}
                </p>
                {draft.importedQuestionIds?.length ? (
                  <p className="question-helper">
                    {draft.importedQuestionIds.length > draft.questionCount
                      ? `${draft.importedQuestionIds.length} uploaded questions are in your question bank. Select ${draft.questionCount} for this quiz.`
                      : draft.importedQuestionIds.length < draft.questionCount
                        ? `${draft.importedQuestionIds.length} uploaded questions are selected. Add ${draft.questionCount - draft.importedQuestionIds.length} more from your question bank.`
                        : 'Your uploaded questions are selected. You can change the selection before creating the quiz.'}
                  </p>
                ) : null}
              </div>

              <QuestionSearchFilters
                search={search}
                onSearchChange={(value) => {
                  setSearch(value)
                  setPage(1)
                  setIsLoading(true)
                  setQuestions([])
                  setTotal(0)
                  setLoadError('')
                }}
                availableTags={availableTags}
                selectedTags={selectedTags}
                onSelectedTagsChange={(value) => {
                  setSelectedTags(value)
                  setPage(1)
                  setIsLoading(true)
                  setQuestions([])
                  setTotal(0)
                  setLoadError('')
                }}
                tagMatch={tagMatch}
                onTagMatchChange={(value) => {
                  setTagMatch(value)
                  setPage(1)
                  setIsLoading(true)
                  setQuestions([])
                  setTotal(0)
                  setLoadError('')
                }}
                isLoadingTags={isLoadingTags}
                tagError={tagLoadError}
                onRetryTags={() => {
                  setTagLoadError('')
                  setIsLoadingTags(true)
                  setTagRetryCount((count) => count + 1)
                }}
                disabled={isCreating}
              />
              {isLoading ? (
                <div className="existing-questions-loading" role="status">
                  <LoadingSpinner label="Loading questions…" />
                </div>
              ) : null}
              {loadError ? (
                <div className="question-feedback question-feedback-error" role="alert">
                  <span>{loadError}</span>
                  <button
                    className="question-text-button"
                    type="button"
                    onClick={retryQuestions}
                  >
                    Try again
                  </button>
                </div>
              ) : null}
              {!isLoading && !loadError && total === 0 ? (
                <p className="existing-questions-empty" role="status">
                  {search || selectedTags.length
                    ? `No questions match these filters for ${draft.topic}.`
                    : `No questions are available for ${draft.topic}.`}
                </p>
              ) : null}
              {!isLoading && !loadError && total > 0 && total < draft.questionCount ? (
                <p className="question-feedback question-feedback-error" role="status">
                  Only {total} questions are available for {draft.topic}; {draft.questionCount}{' '}
                  are needed.
                </p>
              ) : null}

              {questions.length > 0 ? (
                <form className="quiz-question-selection" onSubmit={handleSubmit}>
                  <div className="quiz-question-list">
                    {questions.map((question) => {
                      const questionId = String(question._id)
                      const isSelected = selectedQuestionIds.includes(questionId)
                      const isAtLimit = selectedQuestionIds.length >= draft.questionCount
                      return (
                        <label
                          className={`quiz-question-card${isSelected ? ' is-selected' : ''}`}
                          key={questionId}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={isCreating || (!isSelected && isAtLimit)}
                            onChange={() => handleToggleQuestion(questionId)}
                            aria-label={`Select question: ${question.text}`}
                          />
                          <span className="quiz-question-copy">
                            <strong>{question.text}</strong>
                            {Array.isArray(question.options) ? (
                              <span className="quiz-question-options">
                                {question.options.map((option, index) => (
                                  <span key={`${questionId}-${index}`}>
                                    {String.fromCharCode(65 + index)}. {option}
                                  </span>
                                ))}
                              </span>
                            ) : null}
                          </span>
                        </label>
                      )
                    })}
                  </div>

                  {createError ? (
                    <p className="question-error" role="alert">
                      {createError}
                    </p>
                  ) : null}

                  <nav className="existing-questions-pagination" aria-label="Question pages">
                    <button
                      className="button button-secondary"
                      type="button"
                      disabled={isLoading || page <= 1 || isCreating}
                      onClick={() => changePage(page - 1)}
                    >
                      Previous
                    </button>
                    <span>
                      Page {page} of {pageCount}
                    </span>
                    <button
                      className="button button-secondary"
                      type="button"
                      disabled={isLoading || page >= pageCount || isCreating}
                      onClick={() => changePage(page + 1)}
                    >
                      Next
                    </button>
                  </nav>

                  <button
                    className="button button-primary question-submit"
                    type="submit"
                    disabled={isCreating || selectedQuestionIds.length !== draft.questionCount}
                  >
                    {isCreating ? 'Creating quiz…' : 'Create quiz'}
                  </button>
                </form>
              ) : null}
            </section>
          </>
        )}
      </main>

      <SiteFooter />
    </div>
  )
}

export default TeacherQuizQuestionsPage
