import LoadingSpinner from './LoadingSpinner'

function StudentDashboardOptions({
  assignments,
  isLoadingAssignments,
  isLoadingResults,
  resultsError,
  recentResults,
  onOpenSection,
  onLoadResults,
}) {
  const completedAssignments = assignments.filter((assignment) => assignment.status === 'completed')
  return (
    <section className="dashboard-grid" aria-label="Student tests and progress">
      <article className="dashboard-card dashboard-card-upcoming">
        <div className="dashboard-card-topline">
          <span className="dashboard-card-number">01</span>
          <span className="dashboard-placeholder-tag">Assigned tests</span>
        </div>
        <p className="dashboard-card-eyebrow">NEXT ON YOUR LIST</p>
        <h2>Upcoming tests</h2>
        <p>View and start the tests assigned to you.</p>
        <button
          className="button button-primary student-dashboard-action"
          type="button"
          onClick={() => onOpenSection('assignments')}
        >
          Open assigned tests
        </button>
      </article>

      <article className="dashboard-card">
        <div className="dashboard-card-topline">
          <span className="dashboard-card-number">02</span>
          <span className="dashboard-placeholder-tag">Test history</span>
        </div>
        <p className="dashboard-card-eyebrow">YOUR ACTIVITY</p>
        <h2>Test history</h2>
        <p>Review your completed tests and activity.</p>
        <button
          className="button button-primary student-dashboard-action"
          type="button"
          onClick={() => onOpenSection('history')}
        >
          Open test history
        </button>
      </article>

      <article className="dashboard-card dashboard-card-upcoming">
        <div className="dashboard-card-topline">
          <span className="dashboard-card-number">03</span>
          <span className="dashboard-placeholder-tag">Results</span>
        </div>
        <p className="dashboard-card-eyebrow">YOUR PROGRESS</p>
        <h2>Results</h2>
        <p>Recent scores stay here for 24 hours when your teacher chooses to share them.</p>
        <button
          className="button button-secondary"
          type="button"
          disabled={isLoadingResults || isLoadingAssignments}
          onClick={() => onLoadResults(completedAssignments)}
        >
          {isLoadingResults ? 'Refreshing…' : 'Refresh results'}
        </button>
        {isLoadingResults ? (
          <div role="status"><LoadingSpinner label="Loading your results…" /></div>
        ) : null}
        {resultsError ? (
          <div className="question-feedback question-feedback-error" role="alert">
            <span>{resultsError}</span>
            <button className="question-text-button" type="button" onClick={() => onLoadResults(completedAssignments)}>
              Try again
            </button>
          </div>
        ) : null}
        {!isLoadingResults && !resultsError && recentResults.length === 0 ? (
          <span className="dashboard-empty-state">No tests attempted recently.</span>
        ) : null}
        <div className="student-results-preview">
          {recentResults.map((result) => (
            <article className="student-record-row" key={result.quizId}>
              <div>
                <strong>{result.quizId}</strong>
                <small>Submitted {new Date(result.submittedAt).toLocaleString()}</small>
              </div>
              {Number.isFinite(result.score) ? (
                <span className="student-result-score">
                  Score: {result.score}/{result.total}
                  {Number.isFinite(result.percentage) ? ` · ${result.percentage}%` : ''}
                </span>
              ) : (
                <span className="quiz-management-status">Score hidden by teacher</span>
              )}
            </article>
          ))}
        </div>
      </article>
    </section>
  )
}

export default StudentDashboardOptions
