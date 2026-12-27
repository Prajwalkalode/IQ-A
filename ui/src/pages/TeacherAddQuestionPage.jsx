import { useEffect, useState } from 'react'
import { createQuestion, getQuestionSubjects } from '../api/questionApi'
import { getUserFacingMessage } from '../api/userFacingErrors'
import AccountMenu from '../components/AccountMenu'
import Brand from '../components/Brand'
import LoadingSpinner from '../components/LoadingSpinner'
import SiteFooter from '../components/SiteFooter'
import '../styles/dashboard.css'
import '../styles/question-builder.css'

function TeacherAddQuestionPage({ profile, token, onLogout, onDashboard }) {
  const [subjects, setSubjects] = useState([])
  const [selectedSubject, setSelectedSubject] = useState('')
  const [newSubject, setNewSubject] = useState('')
  const [subjectError, setSubjectError] = useState('')
  const [isAddingSubject, setIsAddingSubject] = useState(false)
  const [isLoadingSubjects, setIsLoadingSubjects] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [retryCount, setRetryCount] = useState(0)
  const [step, setStep] = useState('subject')
  const [text, setText] = useState('')
  const [tags, setTags] = useState('')
  const [options, setOptions] = useState(['', ''])
  const [correctIndex, setCorrectIndex] = useState(0)
  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const subjectInputConflict = Boolean(selectedSubject && newSubject.trim())
  const displayedSubjectError = subjectInputConflict
    ? 'Choose an existing subject or enter a new subject, not both.'
    : subjectError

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
          setLoadError(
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
  }, [retryCount, token])

  const continueWithNewSubject = () => {
    const normalizedSubject = newSubject.trim().toLowerCase()
    if (subjectInputConflict) {
      setSubjectError('Choose an existing subject or enter a new subject, not both.')
      return
    }

    if (!normalizedSubject && !selectedSubject) {
      setSubjectError('Choose a subject or enter a new subject to continue.')
      return
    }

    const existingSubject = subjects.find((subject) => subject === normalizedSubject)
    if (!existingSubject) {
      if (normalizedSubject) {
        setSubjects((currentSubjects) =>
          [...currentSubjects, normalizedSubject].sort((left, right) => left.localeCompare(right)),
        )
      }
    }
    setSelectedSubject(
      normalizedSubject ? existingSubject ?? normalizedSubject : selectedSubject,
    )
    setSubjectError('')
    setSuccessMessage('')
    setIsAddingSubject(false)
    setStep('question')
  }

  const handleSubjectContinue = (event) => {
    event.preventDefault()
    setSubjectError('')
    if (!selectedSubject) {
      setSubjectError('Choose a subject or add a new one to continue.')
      return
    }
    setStep('question')
  }

  const updateOption = (index, value) => {
    setOptions((currentOptions) =>
      currentOptions.map((option, optionIndex) => (optionIndex === index ? value : option)),
    )
  }

  const addOption = () => {
    setOptions((currentOptions) =>
      currentOptions.length < 6 ? [...currentOptions, ''] : currentOptions,
    )
  }

  const removeOption = (index) => {
    setOptions((currentOptions) => currentOptions.filter((_, optionIndex) => optionIndex !== index))
    setCorrectIndex((currentIndex) => {
      if (currentIndex === index) {
        return Math.max(0, index - 1)
      }
      return currentIndex > index ? currentIndex - 1 : currentIndex
    })
  }

  const handleSubmitQuestion = async (event) => {
    event.preventDefault()
    setErrorMessage('')
    setSuccessMessage('')
    setIsSubmitting(true)

    try {
      await createQuestion(token, {
        text: text.trim(),
        options: options.map((option) => option.trim()),
        correctIndex,
        topic: selectedSubject,
        tags: tags.split(',').map((tag) => tag.trim()).filter(Boolean),
      })
      setText('')
      setTags('')
      setOptions(['', ''])
      setCorrectIndex(0)
      setSuccessMessage('Question saved. It is now available in your question bank.')
    } catch (error) {
      setErrorMessage(
        getUserFacingMessage(error, "We couldn't save your question right now. Please try again."),
      )
    } finally {
      setIsSubmitting(false)
    }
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

        <section className="question-builder" aria-labelledby="question-builder-title">
          <div className="question-builder-heading">
            <p className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              Question bank
            </p>
            <h1 id="question-builder-title">
              {step === 'subject' ? 'Choose a subject.' : 'Write a question.'}
            </h1>
            <p>
              {step === 'subject'
                ? 'Start by choosing where this question belongs.'
                : `Add a question and its answer choices for ${selectedSubject}.`}
            </p>
          </div>

          {step === 'subject' ? (
            <form className="question-builder-form" onSubmit={handleSubjectContinue}>
              <label className="question-field">
                <span>Subject</span>
                <select
                  value={selectedSubject}
                  aria-describedby={displayedSubjectError ? 'subject-selection-error' : undefined}
                  onChange={(event) => {
                    setSelectedSubject(event.target.value)
                    setSubjectError('')
                    setSuccessMessage('')
                  }}
                  disabled={isLoadingSubjects || subjects.length === 0}
                >
                  <option value="">
                    {isLoadingSubjects
                      ? 'Loading subjects…'
                      : subjects.length
                        ? 'Select a subject'
                        : 'No subjects yet'}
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
              {loadError ? (
                <div className="question-feedback question-feedback-error" role="alert">
                  <span>{loadError}</span>
                  <button
                    className="question-text-button"
                    type="button"
                    onClick={() => {
                      setLoadError('')
                      setIsLoadingSubjects(true)
                      setRetryCount((count) => count + 1)
                    }}
                  >
                    Try again
                  </button>
                </div>
              ) : null}
              {!isLoadingSubjects && !loadError && subjects.length === 0 ? (
                <p className="question-helper">
                  Your subjects will appear here after you save your first question.
                </p>
              ) : null}

              {isAddingSubject ? (
                <div className="question-new-subject">
                  <label className="question-field" htmlFor="new-subject">
                    <span>New subject name</span>
                    <input
                      id="new-subject"
                      autoFocus
                      value={newSubject}
                      onChange={(event) => {
                        setNewSubject(event.target.value)
                        setSubjectError('')
                      }}
                      placeholder="e.g. Biology"
                      aria-invalid={subjectInputConflict}
                      aria-describedby={displayedSubjectError ? 'subject-selection-error' : undefined}
                    />
                  </label>
                  <p className="question-helper">
                    This subject is saved to your list when you save its first question.
                  </p>
                  <button
                    className="button button-primary"
                    type="button"
                    onClick={continueWithNewSubject}
                    disabled={subjectInputConflict}
                  >
                    Continue with subject
                  </button>
                  <button
                    className="question-text-button"
                    type="button"
                    onClick={() => {
                      setNewSubject('')
                      setSubjectError('')
                      setIsAddingSubject(false)
                    }}
                  >
                    Close new-subject entry
                  </button>
                </div>
              ) : (
                <button
                  className="question-text-button question-add-subject"
                  type="button"
                  onClick={() => {
                    setIsAddingSubject(true)
                    setSubjectError('')
                  }}
                >
                  + Add a new subject
                </button>
              )}

              {displayedSubjectError ? (
                <p id="subject-selection-error" className="question-error" role="alert">
                  {displayedSubjectError}
                </p>
              ) : null}

              {!isAddingSubject ? (
                <button
                  className="button button-primary question-submit"
                  type="submit"
                  disabled={isLoadingSubjects || !selectedSubject}
                >
                  Continue
                </button>
              ) : null}
            </form>
          ) : (
            <form className="question-builder-form" onSubmit={handleSubmitQuestion}>
              <div className="question-selected-subject">
                <span>Subject</span>
                <strong>{selectedSubject}</strong>
                <button
                  className="question-text-button"
                  type="button"
                  onClick={() => {
                    setSuccessMessage('')
                    setStep('subject')
                  }}
                >
                  Change
                </button>
              </div>

              <label className="question-field" htmlFor="question-text">
                <span>Question</span>
                <textarea
                  id="question-text"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  placeholder="Write your question"
                  rows={4}
                  required
                />
              </label>

              <label className="question-field" htmlFor="question-tags">
                <span>Tags (optional)</span>
                <input
                  id="question-tags"
                  value={tags}
                  onChange={(event) => setTags(event.target.value)}
                  placeholder="e.g. algebra, linear equations"
                />
              </label>
              <p className="question-helper">
                Separate multiple tags with commas. You can also add tags later from the question bank.
              </p>

              <fieldset className="question-options">
                <legend>Answer choices</legend>
                <p className="question-helper">Select the radio button beside the correct answer.</p>
                {options.map((option, index) => (
                  <div className="question-option-row" key={`option-${index + 1}`}>
                    <label className="question-correct-choice">
                      <input
                        type="radio"
                        name="correct-answer"
                        value={index}
                        checked={correctIndex === index}
                        onChange={() => setCorrectIndex(index)}
                        aria-label={`Mark choice ${index + 1} as correct`}
                      />
                    </label>
                    <label className="question-field question-option-field">
                      <span>Choice {index + 1}</span>
                      <input
                        value={option}
                        onChange={(event) => updateOption(index, event.target.value)}
                        placeholder={`Enter choice ${index + 1}`}
                        required
                      />
                    </label>
                    {options.length > 2 ? (
                      <button
                        className="question-remove-option"
                        type="button"
                        onClick={() => removeOption(index)}
                        aria-label={`Remove choice ${index + 1}`}
                      >
                        Remove
                      </button>
                    ) : null}
                  </div>
                ))}
                {options.length < 6 ? (
                  <button className="question-text-button" type="button" onClick={addOption}>
                    + Add an answer choice
                  </button>
                ) : null}
              </fieldset>

              {errorMessage ? (
                <p className="question-error" role="alert">
                  {errorMessage}
                </p>
              ) : null}
              {successMessage ? (
                <p className="question-feedback question-feedback-success" role="status">
                  {successMessage}
                </p>
              ) : null}

              <button
                className="button button-primary question-submit"
                type="submit"
                disabled={isSubmitting}
              >
                {isSubmitting ? <LoadingSpinner label="Saving question…" /> : 'Save question'}
              </button>
            </form>
          )}
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}

export default TeacherAddQuestionPage
