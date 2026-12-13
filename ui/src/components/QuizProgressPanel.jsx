import LoadingSpinner from './LoadingSpinner'

function QuizProgressPanel({
  quiz,
  students,
  report,
  isLoading,
  error,
  onClose,
}) {
  return (
    <section className="quiz-management-panel" aria-label={`Student progress for ${quiz.quizId}`}>
      <h3>Student progress for {quiz.quizId}</h3>
      {isLoading ? (
        <div className="existing-questions-loading" role="status">
          <LoadingSpinner label="Loading student progress…" />
        </div>
      ) : null}
      {error ? (
        <div className="question-feedback question-feedback-error" role="alert">
          <span>{error}</span>
        </div>
      ) : null}
      {report ? (
        <>
          <dl className="quiz-management-details">
            <div><dt>Attempts</dt><dd>{report.summary.submissions}</dd></div>
            <div>
              <dt>Average score</dt>
              <dd>
                {report.summary.averagePercentage === null
                  ? 'No submissions'
                  : `${report.summary.averagePercentage}%`}
              </dd>
            </div>
          </dl>
          {report.submissions.length ? (
            <div className="student-table-wrap">
              <table className="student-table" aria-label={`Student progress for ${quiz.quizId}`}>
                <thead>
                  <tr>
                    <th scope="col">Student</th>
                    <th scope="col">Submitted</th>
                    <th scope="col">Score</th>
                    <th scope="col">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {report.submissions.map((submission) => {
                    const student = students.find((item) => item.email === submission.studentEmail)
                    return (
                      <tr key={submission.studentEmail}>
                        <th scope="row">{student?.name || submission.studentEmail}</th>
                        <td>{new Date(submission.submittedAt).toLocaleString()}</td>
                        <td>
                          {submission.score}/{submission.total}
                          {Number.isFinite(submission.percentage)
                            ? ` (${submission.percentage}%)`
                            : ''}
                        </td>
                        <td>{submission.percentage >= 60 ? 'Passed' : 'Failed'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="existing-questions-empty" role="status">
              No students have submitted this quiz yet.
            </p>
          )}
        </>
      ) : null}
      <div className="quiz-management-actions">
        <button className="button button-secondary" type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </section>
  )
}

export default QuizProgressPanel
