const SCORE_VISIBILITY_WINDOW_MS = 24 * 60 * 60 * 1000

export function getRecentResults(results, now = Date.now()) {
  return results.filter((result) => {
    const submittedAt = Date.parse(result.submittedAt)
    return (
      Number.isFinite(submittedAt) &&
      submittedAt <= now &&
      now - submittedAt < SCORE_VISIBILITY_WINDOW_MS
    )
  })
}

export function getAttemptOutcome(result) {
  const percentage = result?.historyPercentage ?? result?.percentage
  if (!Number.isFinite(percentage)) {
    return '—'
  }
  return percentage >= 60 ? 'Passed' : 'Failed'
}
