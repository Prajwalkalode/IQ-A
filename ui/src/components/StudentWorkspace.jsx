import LoadingSpinner from './LoadingSpinner'
import { getAttemptOutcome } from '../utils/studentResults'

function StudentWorkspace({
  activeSection,
  assignments,
  isLoadingAssignments,
  assignmentError,
  isStarting,
  submissionError,
  resultsByQuizId,
  onBack,
  onRetryAssignments,
  onStart,
}) {
  const completedAssignments = assignments.filter((assignment) => assignment.status === 'completed')
  const isAssignments = activeSection === 'assignments'
  return (
    <section className="student-workspace" aria-labelledby="student-workspace-title">
      <div className="student-workspace-heading">
        <div>
          <p className="dashboard-card-eyebrow">{isAssignments ? 'YOUR TESTS' : 'YOUR ACTIVITY'}</p>
          <h2 id="student-workspace-title">{isAssignments ? 'Assigned tests' : 'Test history'}</h2>
          <p>
            {isAssignments
              ? 'Open a test to begin or continue where you left off.'
              : 'Your completed tests include outcome, score, and assigning teacher.'}
          </p>
        </div>
        <button className="button button-secondary" type="button" onClick={onBack}>
          Back to dashboard
        </button>
      </div>

      {isLoadingAssignments ? (
        <div role="status"><LoadingSpinner label={isAssignments ? 'Loading assigned tests…' : 'Loading test history…'} /></div>
      ) : null}
      {assignmentError ? (
        <div className="question-feedback question-feedback-error" role="alert">
          <span>{assignmentError}</span>
          <button className="question-text-button" type="button" onClick={onRetryAssignments}>Try again</button>
        </div>
      ) : null}

      {isAssignments ? (
        <>
          {!isLoadingAssignments && !assignmentError && assignments.every((assignment) => assignment.status === 'completed') ? (
            <p className="dashboard-empty-state">No upcoming tests</p>
          ) : null}
          {!isLoadingAssignments && !assignmentError && assignments.some((assignment) => assignment.status !== 'completed') ? (
            <div className="student-table-wrap">
              <table className="student-table" aria-label="Assigned tests">
                <thead>
                  <tr><th scope="col">Test</th><th scope="col">Questions</th><th scope="col">Action</th></tr>
                </thead>
                <tbody>
                  {assignments.filter((assignment) => assignment.status !== 'completed').map((assignment) => (
                    <tr key={assignment.quizId}>
                      <th scope="row">{assignment.quizId}</th>
                      <td>{assignment.questionCount}</td>
                      <td>
                        <button
                          className="button button-primary"
                          type="button"
                          disabled={isStarting !== ''}
                          onClick={() => onStart(assignment.quizId)}
                        >
                          {isStarting === assignment.quizId ? 'Opening…' : 'Start'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {submissionError ? <p className="question-error" role="alert">{submissionError}</p> : null}
        </>
      ) : (
        <>
          {!isLoadingAssignments && !assignmentError && completedAssignments.length === 0 ? (
            <p className="dashboard-empty-state">No completed tests yet</p>
          ) : null}
          {!isLoadingAssignments && !assignmentError && completedAssignments.length > 0 ? (
            <div className="student-table-wrap">
              <table className="student-table" aria-label="Test history">
                <thead>
                  <tr>
                    <th scope="col">Test</th>
                    <th scope="col">Submitted</th>
                    <th scope="col">Status</th>
                    <th scope="col">Passed / Failed</th>
                    <th scope="col">Score</th>
                    <th scope="col">Assigned by</th>
                  </tr>
                </thead>
                <tbody>
                  {completedAssignments.map((assignment) => {
                    const result = resultsByQuizId.get(assignment.quizId)
                    return (
                      <tr key={assignment.quizId}>
                        <th scope="row">{assignment.quizId}</th>
                        <td>{result ? new Date(result.submittedAt).toLocaleString() : '—'}</td>
                        <td>Completed</td>
                        <td>{getAttemptOutcome(result)}</td>
                        <td>
                          {Number.isSafeInteger(result?.historyScore ?? result?.score) &&
                          Number.isSafeInteger(result?.historyTotal ?? result?.total)
                            ? `${result.historyScore ?? result.score}/${result.historyTotal ?? result.total}${Number.isFinite(result.historyPercentage ?? result.percentage) ? ` (${result.historyPercentage ?? result.percentage}%)` : ''}`
                            : 'Hidden'}
                        </td>
                        <td>
                          {[result?.assignedByName, assignment.assignedByName].find((name) =>
                            typeof name === 'string' && name.trim() && !name.includes('@'),
                          ) || 'Unknown teacher'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      )}
    </section>
  )
}

export default StudentWorkspace
