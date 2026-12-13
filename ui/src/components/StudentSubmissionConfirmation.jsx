function StudentSubmissionConfirmation({ result, onViewResults }) {
  const hasScore = Number.isFinite(result.score) && Number.isFinite(result.total)
  return (
    <section className="student-quiz-panel" role="status">
      <div className="student-quiz-heading">
        <div>
          <p className="dashboard-card-eyebrow">TEST SUBMITTED</p>
          <h2>Your responses have been submitted.</h2>
        </div>
      </div>
      {hasScore ? (
        <p className="student-quiz-result">
          Score: {result.score}/{result.total}
          {Number.isFinite(result.percentage) ? ` (${result.percentage}%)` : ''}
        </p>
      ) : (
        <p>Your teacher has hidden the score for this test.</p>
      )}
      <button className="button button-primary" type="button" onClick={onViewResults}>
        View results
      </button>
    </section>
  )
}

export default StudentSubmissionConfirmation
