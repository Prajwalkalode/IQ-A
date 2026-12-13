function StudentQuizAttempt({
  assignment,
  answers,
  isSubmitting,
  submissionError,
  onAnswerChange,
  onSubmit,
  onSaveForLater,
}) {
  return (
    <section className="student-quiz-panel" aria-labelledby="active-quiz-title">
      <div className="student-quiz-heading">
        <div>
          <p className="dashboard-card-eyebrow">ASSIGNED TEST</p>
          <h2 id="active-quiz-title">{assignment.quizId}</h2>
        </div>
        <span>{assignment.questions.length} questions</span>
      </div>
      <form className="student-quiz-form" onSubmit={onSubmit}>
        {assignment.questions.map((question, questionIndex) => (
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
                    onChange={() => onAnswerChange(question.questionId, optionIndex)}
                  />
                  <span>{String.fromCharCode(65 + optionIndex)}. {option}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        {submissionError ? <p className="question-error" role="alert">{submissionError}</p> : null}
        <div className="quiz-management-actions">
          <button className="button button-primary" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Submitting…' : 'Submit test'}
          </button>
          <button
            className="button button-secondary"
            type="button"
            disabled={isSubmitting}
            onClick={onSaveForLater}
          >
            Save for later
          </button>
        </div>
      </form>
    </section>
  )
}

export default StudentQuizAttempt
