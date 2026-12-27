import { useEffect, useMemo, useState } from 'react'
import { listOrganizationGroups, listStudents } from '../api/identityApi'
import { getQuestions, getQuestionTags } from '../api/questionApi'
import {
  assignQuiz,
  getTeacherQuizzes,
  updateQuiz,
} from '../api/quizApi'
import { getQuizSubmissions } from '../api/submissionApi'
import { getUserFacingMessage } from '../api/userFacingErrors'
import { filterAssignmentRecipients } from '../utils/assignmentRecipients'
import AccountMenu from '../components/AccountMenu'
import Brand from '../components/Brand'
import LoadingSpinner from '../components/LoadingSpinner'
import QuestionSearchFilters from '../components/QuestionSearchFilters'
import SiteFooter from '../components/SiteFooter'
import { toggleSelectedQuestion } from '../utils/quizDetails'
import QuizSearchToolbar from '../components/QuizSearchToolbar'
import QuizProgressPanel from '../components/QuizProgressPanel'
import '../styles/dashboard.css'
import '../styles/question-builder.css'
import '../styles/quiz-management.css'

const PAGE_SIZE = 10
const MAX_ASSIGNED_STUDENTS = 100

function TeacherManageQuizPage({
  profile,
  token,
  onLogout,
  onDashboard,
  initialProgressMode = false,
}) {
  const [quizzes, setQuizzes] = useState([])
  const [students, setStudents] = useState([])
  const [groups, setGroups] = useState([])
  const [isLoadingGroups, setIsLoadingGroups] = useState(true)
  const [groupError, setGroupError] = useState('')
  const [isLoadingQuizzes, setIsLoadingQuizzes] = useState(true)
  const [isLoadingStudents, setIsLoadingStudents] = useState(true)
  const [quizError, setQuizError] = useState('')
  const [studentError, setStudentError] = useState('')
  const [quizRetry, setQuizRetry] = useState(0)
  const [studentRetry, setStudentRetry] = useState(0)
  const [panel, setPanel] = useState(null)
  const [selectedQuestionIds, setSelectedQuestionIds] = useState([])
  const [questions, setQuestions] = useState([])
  const [questionTotal, setQuestionTotal] = useState(0)
  const [questionPage, setQuestionPage] = useState(1)
  const [questionRetry, setQuestionRetry] = useState(0)
  const [questionSearch, setQuestionSearch] = useState('')
  const [debouncedQuestionSearch, setDebouncedQuestionSearch] = useState('')
  const [availableQuestionTags, setAvailableQuestionTags] = useState([])
  const [selectedQuestionTags, setSelectedQuestionTags] = useState([])
  const [questionTagMatch, setQuestionTagMatch] = useState('any')
  const [questionTagRetry, setQuestionTagRetry] = useState(0)
  const [questionTagLoadError, setQuestionTagLoadError] = useState('')
  const [isLoadingQuestionTags, setIsLoadingQuestionTags] = useState(false)
  const [isLoadingQuestions, setIsLoadingQuestions] = useState(false)
  const [questionError, setQuestionError] = useState('')
  const [selectedStudents, setSelectedStudents] = useState([])
  const [selectedGroups, setSelectedGroups] = useState([])
  const [recipientSearch, setRecipientSearch] = useState('')
  const [savingQuizId, setSavingQuizId] = useState('')
  const [isSavingPanel, setIsSavingPanel] = useState(false)
  const [actionError, setActionError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [quizSearch, setQuizSearch] = useState('')
  const [progressByQuiz, setProgressByQuiz] = useState({})
  const [progressLoadingQuizId, setProgressLoadingQuizId] = useState('')
  const [progressErrorByQuiz, setProgressErrorByQuiz] = useState({})

  useEffect(() => {
    let active = true
    getTeacherQuizzes(token)
      .then((loadedQuizzes) => {
        if (active) {
          setQuizzes(loadedQuizzes)
          setQuizError('')
        }
      })
      .catch((error) => {
        if (active) {
          setQuizError(
            getUserFacingMessage(error, "We couldn't load your quizzes right now. Please try again."),
          )
        }
      })
      .finally(() => {
        if (active) {
          setIsLoadingQuizzes(false)
        }
      })

    return () => {
      active = false
    }
  }, [quizRetry, token])

  useEffect(() => {
    let active = true
    listStudents(token)
      .then((loadedStudents) => {
        if (active) {
          setStudents(loadedStudents)
          setStudentError('')
        }
      })
      .catch((error) => {
        if (active) {
          setStudentError(
            getUserFacingMessage(error, "We couldn't load the student list right now. Please try again."),
          )
        }
      })
      .finally(() => {
        if (active) {
          setIsLoadingStudents(false)
        }
      })

    return () => {
      active = false
    }
  }, [studentRetry, token])

  useEffect(() => {
    let active = true
    listOrganizationGroups(token)
      .then((loadedGroups) => {
        if (active) {
          setGroups(loadedGroups)
          setGroupError('')
        }
      })
      .catch((error) => {
        if (active) {
          setGroupError(
            getUserFacingMessage(error, "We couldn't load student groups right now."),
          )
        }
      })
      .finally(() => {
        if (active) setIsLoadingGroups(false)
      })
    return () => {
      active = false
    }
  }, [token])

  const activeQuizId = panel?.quizId
  const activeQuizTopic = quizzes.find((quiz) => quiz.quizId === activeQuizId)?.topic

  useEffect(() => {
    const timer = setTimeout(
      () => setDebouncedQuestionSearch(questionSearch.trim()),
      250,
    )
    return () => clearTimeout(timer)
  }, [questionSearch])

  useEffect(() => {
    if (!activeQuizId || panel?.type !== 'questions') {
      return undefined
    }
    let active = true
    getQuestions(token, {
      topic: activeQuizTopic,
      search: debouncedQuestionSearch,
      tags: selectedQuestionTags,
      tagMatch: questionTagMatch,
      page: questionPage,
      limit: PAGE_SIZE,
    })
      .then((result) => {
        if (active) {
          setQuestions(result.questions)
          setQuestionTotal(result.total)
          setQuestionPage(result.page)
        }
      })
      .catch((error) => {
        if (active) {
          setQuestionError(
            getUserFacingMessage(error, "We couldn't load questions right now. Please try again."),
          )
        }
      })
      .finally(() => {
        if (active) {
          setIsLoadingQuestions(false)
        }
      })

    return () => {
      active = false
    }
  }, [
    activeQuizId,
    activeQuizTopic,
    debouncedQuestionSearch,
    panel?.type,
    questionPage,
    questionRetry,
    questionTagMatch,
    selectedQuestionTags,
    token,
  ])

  useEffect(() => {
    if (!activeQuizId || panel?.type !== 'questions') {
      return undefined
    }
    let active = true
    setQuestionTagLoadError('')
    getQuestionTags(token, activeQuizTopic)
      .then((tags) => {
        if (active) setAvailableQuestionTags(tags)
      })
      .catch((error) => {
        if (active) {
          setQuestionTagLoadError(
            getUserFacingMessage(error, "We couldn't load question tags right now. Please try again."),
          )
        }
      })
      .finally(() => {
        if (active) setIsLoadingQuestionTags(false)
      })
    return () => {
      active = false
    }
  }, [activeQuizId, activeQuizTopic, panel?.type, questionTagRetry, token])

  const { visibleStudents, visibleGroups } = useMemo(() => {
    const recipients = filterAssignmentRecipients(students, groups, recipientSearch)
    return {
      visibleStudents: recipients.students,
      visibleGroups: recipients.groups,
    }
  }, [groups, recipientSearch, students])

  const visibleQuizzes = useMemo(() => {
    const search = quizSearch.trim().toLowerCase()
    const sorted = [...quizzes].sort((left, right) =>
      String(right.createdAt || '').localeCompare(String(left.createdAt || '')),
    )
    if (!search) {
      return sorted.slice(0, 5)
    }
    return sorted.filter((quiz) => quiz.quizId.toLowerCase().includes(search))
  }, [quizSearch, quizzes])

  const refreshQuiz = (updatedQuiz) => {
    setQuizzes((current) =>
      current.map((quiz) => (quiz.quizId === updatedQuiz.quizId ? updatedQuiz : quiz)),
    )
  }

  const saveSettings = async (quiz, updates) => {
    setSavingQuizId(quiz.quizId)
    setActionError('')
    setFeedback('')
    try {
      refreshQuiz(await updateQuiz(token, quiz.quizId, updates))
      setFeedback(`Updated ${quiz.quizId}.`)
    } catch (error) {
      setActionError(
        getUserFacingMessage(error, "We couldn't update this quiz right now. Please try again."),
      )
    } finally {
      setSavingQuizId('')
    }
  }

  const openQuestionEditor = (quiz) => {
    setPanel({ type: 'questions', quizId: quiz.quizId })
    setSelectedQuestionIds(quiz.questionIds || [])
    setQuestionPage(1)
    setQuestionRetry(0)
    setQuestionSearch('')
    setDebouncedQuestionSearch('')
    setSelectedQuestionTags([])
    setQuestionTagMatch('any')
    setQuestionTotal(0)
    setQuestions([])
    setQuestionError('')
    setIsLoadingQuestions(true)
    setIsLoadingQuestionTags(true)
    setActionError('')
    setFeedback('')
    setSelectedStudents([])
    setSelectedGroups([])
  }

  const openAssignmentPanel = (quiz) => {
    setPanel({ type: 'students', quizId: quiz.quizId })
    setSelectedStudents([])
    setSelectedGroups([])
    setRecipientSearch('')
    setActionError('')
    setFeedback('')
  }

  const openProgressPanel = async (quiz) => {
    if (panel?.quizId === quiz.quizId && panel.type === 'progress') {
      closePanel()
      return
    }
    setPanel({ type: 'progress', quizId: quiz.quizId })
    if (progressByQuiz[quiz.quizId]) {
      return
    }
    setProgressLoadingQuizId(quiz.quizId)
    setProgressErrorByQuiz((current) => ({ ...current, [quiz.quizId]: '' }))
    try {
      const report = await getQuizSubmissions(token, quiz.quizId)
      setProgressByQuiz((current) => ({
        ...current,
        [quiz.quizId]: report,
      }))
    } catch (error) {
      setProgressErrorByQuiz((current) => ({
        ...current,
        [quiz.quizId]: getUserFacingMessage(
          error,
          "We couldn't load student progress right now. Please try again.",
        ),
      }))
    } finally {
      setProgressLoadingQuizId('')
    }
  }

  const closePanel = () => {
    setPanel(null)
    setQuestionError('')
    setQuestionTagLoadError('')
    setActionError('')
  }

  const changeQuestionPage = (nextPage) => {
    setIsLoadingQuestions(true)
    setQuestionError('')
    setQuestions([])
    setQuestionTotal(0)
    setQuestionPage(nextPage)
  }

  const retryQuestionLoad = () => {
    setIsLoadingQuestions(true)
    setQuestionError('')
    setQuestionRetry((count) => count + 1)
  }

  const retryQuizList = () => {
    setIsLoadingQuizzes(true)
    setQuizError('')
    setQuizRetry((count) => count + 1)
  }

  const retryStudentList = () => {
    setIsLoadingStudents(true)
    setStudentError('')
    setStudentRetry((count) => count + 1)
  }

  const toggleStudent = (email) => {
    setSelectedStudents((current) => {
      if (current.includes(email)) {
        return current.filter((selectedEmail) => selectedEmail !== email)
      }
      if (current.length >= MAX_ASSIGNED_STUDENTS) {
        setActionError(`You can assign a quiz to at most ${MAX_ASSIGNED_STUDENTS} students at a time.`)
        return current
      }
      setActionError('')
      return [...current, email]
    })
  }

  const toggleVisibleStudents = () => {
    const visibleEmails = visibleStudents.map((student) => student.email)
    const allVisibleSelected = visibleEmails.every((email) => selectedStudents.includes(email))
    if (allVisibleSelected) {
      setSelectedStudents((current) => current.filter((email) => !visibleEmails.includes(email)))
      return
    }
    setSelectedStudents((current) => {
      const merged = [...new Set([...current, ...visibleEmails])]
      if (merged.length > MAX_ASSIGNED_STUDENTS) {
        setActionError(`Select no more than ${MAX_ASSIGNED_STUDENTS} students at a time.`)
        return current
      }
      setActionError('')
      return merged
    })
  }

  const saveQuestionSelection = async (quiz) => {
    if (selectedQuestionIds.length !== quiz.questionCount || isSavingPanel) {
      return
    }
    setIsSavingPanel(true)
    setActionError('')
    setFeedback('')
    try {
      refreshQuiz(
        await updateQuiz(token, quiz.quizId, { questionIds: selectedQuestionIds }),
      )
      setFeedback(
        `Updated ${quiz.quizId}; its existing student assignments now use the selected questions.`,
      )
      setPanel(null)
    } catch (error) {
      setActionError(
        getUserFacingMessage(error, "We couldn't update this quiz right now. Please try again."),
      )
    } finally {
      setIsSavingPanel(false)
    }
  }

  const submitAssignments = async (quiz) => {
    if ((!selectedStudents.length && !selectedGroups.length) || isSavingPanel) {
      return
    }
    setIsSavingPanel(true)
    setActionError('')
    setFeedback('')
    try {
      const result = await assignQuiz(token, quiz.quizId, selectedStudents, selectedGroups)
      setFeedback(
        `Assigned to ${result.assigned.length} student${result.assigned.length === 1 ? '' : 's'}; ${result.alreadyAssigned.length} already had this quiz.`,
      )
      setSelectedStudents([])
      setSelectedGroups([])
    } catch (error) {
      setActionError(
        getUserFacingMessage(error, "We couldn't assign this quiz right now. Please try again."),
      )
    } finally {
      setIsSavingPanel(false)
    }
  }

  const allVisibleStudentsSelected =
    visibleStudents.length > 0 &&
    visibleStudents.every((student) => selectedStudents.includes(student.email))
  const assignmentTargets = [
    selectedStudents.length
      ? `${selectedStudents.length} individual student${selectedStudents.length === 1 ? '' : 's'}`
      : '',
    selectedGroups.length
      ? `${selectedGroups.length} group${selectedGroups.length === 1 ? '' : 's'}`
      : '',
  ].filter(Boolean).join(' and ')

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

        <section className="question-builder" aria-labelledby="manage-quizzes-title">
          <div className="question-builder-heading">
            <p className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              Assessment builder
            </p>
            <h1 id="manage-quizzes-title">
              {initialProgressMode ? 'Track quiz progress.' : 'Manage quizzes.'}
            </h1>
            <p>
              {initialProgressMode
                ? 'Search your quizzes and view student scores and attempt progress.'
                : 'View your quizzes, update their questions, and assign them to students.'}
            </p>
          </div>

          {feedback ? <p className="question-feedback question-feedback-success" role="status">{feedback}</p> : null}
          {actionError ? <p className="question-error" role="alert">{actionError}</p> : null}

          {isLoadingQuizzes ? (
            <div className="existing-questions-loading" role="status">
              <LoadingSpinner label="Loading your quizzes…" />
            </div>
          ) : null}
          {quizError ? (
            <div className="question-feedback question-feedback-error" role="alert">
              <span>{quizError}</span>
              <button
                className="question-text-button"
                type="button"
                onClick={retryQuizList}
              >
                Try again
              </button>
            </div>
          ) : null}
          {!isLoadingQuizzes && !quizError && quizzes.length === 0 ? (
            <div className="existing-questions-empty" role="status">
              <h2>No quizzes to manage yet.</h2>
              <p>Create a quiz first, then return here to edit it or assign students.</p>
            </div>
          ) : null}

          {!isLoadingQuizzes && !quizError && quizzes.length > 0 ? (
            <QuizSearchToolbar
              quizSearch={quizSearch}
              onSearchChange={setQuizSearch}
              visibleCount={visibleQuizzes.length}
            />
          ) : null}

          {!isLoadingQuizzes && !quizError && quizzes.length > 0 && visibleQuizzes.length === 0 ? (
            <div className="existing-questions-empty" role="status">
              <h2>No quizzes match “{quizSearch.trim()}”.</h2>
              <p>Try a shorter or different quiz ID.</p>
            </div>
          ) : null}

          <div className="quiz-management-list">
            {visibleQuizzes.map((quiz) => {
              const isPanelOpen = panel?.quizId === quiz.quizId
              return (
                <article className="quiz-management-card" key={quiz.quizId}>
                  <div className="quiz-management-card-heading">
                    <div>
                      <p className="dashboard-card-eyebrow">QUIZ</p>
                      <h2>{quiz.quizId}</h2>
                    </div>
                    <span className={`quiz-management-status${quiz.isActive ? ' is-active' : ''}`}>
                      {quiz.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <dl className="quiz-management-details">
                    <div><dt>Subject</dt><dd>{quiz.topic || 'Any subject'}</dd></div>
                    <div><dt>Questions</dt><dd>{quiz.questionCount}</dd></div>
                    <div><dt>Score visibility</dt><dd>{quiz.revealScore ? 'Shown' : 'Hidden'}</dd></div>
                    <div><dt>Answer key</dt><dd>v{quiz.answerKeyVersion || 0}</dd></div>
                  </dl>
                  {quiz.questionIds ? (
                    <p className="question-helper">Uses a fixed set of teacher-selected questions.</p>
                  ) : (
                    <p className="question-helper">Select questions before assigning this quiz.</p>
                  )}

                  <div className="quiz-management-actions">
                    {initialProgressMode ? (
                      <button
                        className="button button-primary"
                        type="button"
                        disabled={isSavingPanel}
                        onClick={() => openProgressPanel(quiz)}
                      >
                        {isPanelOpen && panel.type === 'progress' ? 'Close progress' : 'View student scores'}
                      </button>
                    ) : null}
                    {!initialProgressMode ? (
                    <>
                    <button
                      className="button button-secondary"
                      type="button"
                      disabled={savingQuizId === quiz.quizId || isSavingPanel}
                      onClick={() =>
                        isPanelOpen && panel.type === 'questions'
                          ? closePanel()
                          : openQuestionEditor(quiz)
                      }
                    >
                      {isPanelOpen && panel.type === 'questions' ? 'Close editor' : 'Edit questions'}
                    </button>
                    <button
                      className="button button-secondary"
                      type="button"
                      disabled={savingQuizId === quiz.quizId || isSavingPanel}
                      onClick={() =>
                        isPanelOpen && panel.type === 'students'
                          ? closePanel()
                          : openAssignmentPanel(quiz)
                      }
                    >
                      {isPanelOpen && panel.type === 'students' ? 'Close assignment' : 'Assign students or groups'}
                    </button>
                    <button
                      className="button button-secondary"
                      type="button"
                      disabled={savingQuizId === quiz.quizId || isSavingPanel}
                      onClick={() => openProgressPanel(quiz)}
                    >
                      {isPanelOpen && panel.type === 'progress' ? 'Close progress' : 'View progress'}
                    </button>
                    <button
                      className="button button-secondary"
                      type="button"
                      disabled={savingQuizId === quiz.quizId || isSavingPanel}
                      onClick={() => saveSettings(quiz, { revealScore: !quiz.revealScore })}
                    >
                      {quiz.revealScore ? 'Hide score' : 'Show score'}
                    </button>
                    <button
                      className="button button-secondary"
                      type="button"
                      disabled={savingQuizId === quiz.quizId || isSavingPanel}
                      onClick={() => saveSettings(quiz, { isActive: !quiz.isActive })}
                    >
                      {quiz.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                    </>
                    ) : null}
                  </div>

                  {isPanelOpen && panel.type === 'questions' ? (
                    <section className="quiz-management-panel" aria-label={`Edit ${quiz.quizId} questions`}>
                      <h3>Choose {quiz.questionCount} questions for {quiz.quizId}</h3>
                      <p className="quiz-selection-count" aria-live="polite">
                        Questions selected: {selectedQuestionIds.length}/{quiz.questionCount}
                      </p>
                      <QuestionSearchFilters
                        search={questionSearch}
                        onSearchChange={(value) => {
                          setQuestionSearch(value)
                          setQuestionPage(1)
                          setIsLoadingQuestions(true)
                          setQuestions([])
                          setQuestionTotal(0)
                        }}
                        availableTags={availableQuestionTags}
                        selectedTags={selectedQuestionTags}
                        onSelectedTagsChange={(value) => {
                          setSelectedQuestionTags(value)
                          setQuestionPage(1)
                          setIsLoadingQuestions(true)
                          setQuestions([])
                          setQuestionTotal(0)
                        }}
                        tagMatch={questionTagMatch}
                        onTagMatchChange={(value) => {
                          setQuestionTagMatch(value)
                          setQuestionPage(1)
                          setIsLoadingQuestions(true)
                          setQuestions([])
                          setQuestionTotal(0)
                        }}
                        isLoadingTags={isLoadingQuestionTags}
                        tagError={questionTagLoadError}
                        onRetryTags={() => {
                          setIsLoadingQuestionTags(true)
                          setQuestionTagRetry((count) => count + 1)
                        }}
                        disabled={isSavingPanel}
                      />
                      {isLoadingQuestions ? (
                        <div className="existing-questions-loading" role="status">
                          <LoadingSpinner label="Loading questions…" />
                        </div>
                      ) : null}
                      {questionError ? (
                        <div className="question-feedback question-feedback-error" role="alert">
                          <span>{questionError}</span>
                          <button
                            className="question-text-button"
                            type="button"
                            onClick={retryQuestionLoad}
                          >
                            Try again
                          </button>
                        </div>
                      ) : null}
                      {!isLoadingQuestions && !questionError && !questionTotal ? (
                        <p className="existing-questions-empty" role="status">
                          {questionSearch || selectedQuestionTags.length
                            ? 'No questions match these filters for this quiz’s subject.'
                            : 'No questions are available for this quiz’s subject.'}
                        </p>
                      ) : null}
                      {questions.length > 0 ? (
                        <>
                          <div className="quiz-question-list">
                            {questions.map((question) => {
                              const questionId = String(question._id)
                              const isSelected = selectedQuestionIds.includes(questionId)
                              const atLimit = selectedQuestionIds.length >= quiz.questionCount
                              return (
                                <label
                                  className={`quiz-question-card${isSelected ? ' is-selected' : ''}`}
                                  key={questionId}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    disabled={isSavingPanel || (!isSelected && atLimit)}
                                    onChange={() =>
                                      setSelectedQuestionIds((current) =>
                                        toggleSelectedQuestion(current, questionId, quiz.questionCount),
                                      )
                                    }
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
                          <nav className="existing-questions-pagination" aria-label="Question pages">
                            <button
                              className="button button-secondary"
                              type="button"
                              disabled={isLoadingQuestions || questionPage <= 1 || isSavingPanel}
                              onClick={() => changeQuestionPage(questionPage - 1)}
                            >
                              Previous
                            </button>
                            <span>
                              Page {questionPage} of {Math.max(1, Math.ceil(questionTotal / PAGE_SIZE))}
                            </span>
                            <button
                              className="button button-secondary"
                              type="button"
                              disabled={
                                isLoadingQuestions ||
                                questionPage * PAGE_SIZE >= questionTotal ||
                                isSavingPanel
                              }
                              onClick={() => changeQuestionPage(questionPage + 1)}
                            >
                              Next
                            </button>
                          </nav>
                        </>
                      ) : null}
                      <div className="quiz-management-actions">
                        <button
                          className="button button-primary"
                          type="button"
                          disabled={
                            isSavingPanel ||
                            isLoadingQuestions ||
                            selectedQuestionIds.length !== quiz.questionCount
                          }
                          onClick={() => saveQuestionSelection(quiz)}
                        >
                          {isSavingPanel ? 'Saving…' : 'Save questions'}
                        </button>
                        <button className="button button-secondary" type="button" onClick={closePanel}>
                          Cancel
                        </button>
                      </div>
                    </section>
                  ) : null}

                  {isPanelOpen && panel.type === 'students' ? (
                    <section className="quiz-management-panel" aria-label={`Assign ${quiz.quizId} to students`}>
                      <h3>Assign {quiz.quizId}</h3>
                      <p className="question-helper">
                        Assign individually, to one or more student groups, or both. Group assignments include
                        current members only; membership changes affect future assignments.
                      </p>
                      <label className="question-field">
                        <span>Search students or groups</span>
                        <input
                          type="search"
                          value={recipientSearch}
                          onChange={(event) => setRecipientSearch(event.target.value)}
                          aria-describedby="quiz-recipient-search-help"
                        />
                      </label>
                      <p id="quiz-recipient-search-help" className="question-helper">
                        Search students by name or email, or groups by name.
                      </p>
                      <div className="quiz-recipient-results">
                        <fieldset className="quiz-group-selection">
                          <legend>Groups ({selectedGroups.length} selected)</legend>
                          {isLoadingGroups ? (
                            <div className="existing-questions-loading" role="status">
                              <LoadingSpinner label="Loading groups…" />
                            </div>
                          ) : null}
                          {groupError ? (
                            <p className="question-error" role="alert">{groupError}</p>
                          ) : null}
                          {!isLoadingGroups && !groupError && groups.length === 0 ? (
                            <p className="existing-questions-empty" role="status">
                              No student groups yet. Create one from Manage groups on your dashboard.
                            </p>
                          ) : null}
                          {!isLoadingGroups && !groupError && groups.length > 0 && visibleGroups.length === 0 ? (
                            <p className="existing-questions-empty" role="status">
                              No groups match this search.
                            </p>
                          ) : null}
                          {visibleGroups.length > 0 ? (
                            <div className="quiz-roster-list">
                              {visibleGroups.map((group) => (
                                <label className="quiz-roster-student" key={group.groupId}>
                                  <input
                                    type="checkbox"
                                    checked={selectedGroups.includes(group.groupId)}
                                    disabled={isSavingPanel}
                                    onChange={() =>
                                      setSelectedGroups((current) =>
                                        current.includes(group.groupId)
                                          ? current.filter((id) => id !== group.groupId)
                                          : [...current, group.groupId],
                                      )
                                    }
                                  />
                                  <span>
                                    <strong>{group.name}</strong>
                                    <small>{group.memberCount} students</small>
                                  </span>
                                </label>
                              ))}
                            </div>
                          ) : null}
                        </fieldset>
                        <fieldset className="quiz-group-selection">
                          <legend>Students ({selectedStudents.length} selected)</legend>
                          {isLoadingStudents ? (
                            <div className="existing-questions-loading" role="status">
                              <LoadingSpinner label="Loading students…" />
                            </div>
                          ) : null}
                          {studentError ? (
                            <div className="question-feedback question-feedback-error" role="alert">
                              <span>{studentError}</span>
                              <button
                                className="question-text-button"
                                type="button"
                                onClick={retryStudentList}
                              >
                                Try again
                              </button>
                            </div>
                          ) : null}
                          {!isLoadingStudents && !studentError && students.length === 0 ? (
                            <p className="existing-questions-empty" role="status">
                              No registered students are available to assign.
                            </p>
                          ) : null}
                          {!isLoadingStudents && !studentError && students.length > 0 ? (
                            <>
                              <div className="quiz-roster-toolbar">
                                <span>{selectedStudents.length}/{MAX_ASSIGNED_STUDENTS} selected</span>
                                <button
                                  className="question-text-button"
                                  type="button"
                                  onClick={toggleVisibleStudents}
                                >
                                  {allVisibleStudentsSelected
                                    ? 'Clear visible students'
                                    : 'Select visible students'}
                                </button>
                              </div>
                              {visibleStudents.length === 0 ? (
                                <p className="existing-questions-empty" role="status">
                                  No students match this search.
                                </p>
                              ) : null}
                              {visibleStudents.length > 0 ? (
                                <div className="quiz-roster-list">
                                  {visibleStudents.map((student) => {
                                    const isSelected = selectedStudents.includes(student.email)
                                    return (
                                      <label className="quiz-roster-student" key={student.email}>
                                        <input
                                          type="checkbox"
                                          checked={isSelected}
                                          disabled={
                                            isSavingPanel ||
                                            (!isSelected &&
                                              selectedStudents.length >= MAX_ASSIGNED_STUDENTS)
                                          }
                                          onChange={() => toggleStudent(student.email)}
                                        />
                                        <span>
                                          <strong>{student.name}</strong>
                                          <small>{student.email}</small>
                                        </span>
                                      </label>
                                    )
                                  })}
                                </div>
                              ) : null}
                            </>
                          ) : null}
                        </fieldset>
                      </div>
                      <div className="quiz-management-actions">
                        <button
                          className="button button-primary"
                          type="button"
                          disabled={
                            isSavingPanel ||
                            (selectedStudents.length > 0 && (isLoadingStudents || studentError !== '')) ||
                            (isLoadingGroups && selectedGroups.length > 0) ||
                            (groupError !== '' && selectedGroups.length > 0) ||
                            (!selectedStudents.length && !selectedGroups.length)
                          }
                          onClick={() => submitAssignments(quiz)}
                        >
                          {isSavingPanel
                            ? 'Assigning…'
                            : `Assign to ${assignmentTargets}`}
                        </button>
                        <button className="button button-secondary" type="button" onClick={closePanel}>
                          Close
                        </button>
                      </div>
                    </section>
                  ) : null}
                  {isPanelOpen && panel.type === 'progress' ? (
                    <QuizProgressPanel
                      quiz={quiz}
                      students={students}
                      report={progressByQuiz[quiz.quizId]}
                      isLoading={progressLoadingQuizId === quiz.quizId}
                      error={progressErrorByQuiz[quiz.quizId]}
                      onClose={closePanel}
                    />
                  ) : null}
                </article>
              )
            })}
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  )
}

export default TeacherManageQuizPage
