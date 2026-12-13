const { isWithinScoreVisibilityWindow, percentage } = require('./submissionScoring');

function mySubmissionResponse(submission, assignment) {
	const response = {
		quizId: submission.quizId,
		submittedAt: submission.submittedAt,
		status: 'submitted',
	};
	if (assignment) {
		response.assignedByName =
			assignment.assignedByName || assignment.assignedByEmail || null;
		response.assignedByEmail = assignment.assignedByEmail || null;
	}
	if (assignment && assignment.revealScore) {
		response.historyScore = submission.score;
		response.historyTotal = submission.total;
		response.historyPercentage = percentage(submission.score, submission.total);
	}
	if (
		assignment &&
		assignment.revealScore &&
		isWithinScoreVisibilityWindow(submission.submittedAt)
	) {
		response.score = submission.score;
		response.total = submission.total;
		response.percentage = percentage(submission.score, submission.total);
	}
	return response;
}

function quizReportResponse(quizId, submissions) {
	const summaryPercentages = submissions
		.map(({ score, total }) => percentage(score, total))
		.filter((value) => value !== null);
	const averagePercentage = summaryPercentages.length
		? summaryPercentages.reduce((sum, value) => sum + value, 0) /
			summaryPercentages.length
		: null;

	return {
		quizId,
		summary: {
			submissions: submissions.length,
			averagePercentage,
		},
		submissions: submissions.map((submission) => ({
			studentEmail: submission.studentEmail,
			score: submission.score,
			total: submission.total,
			percentage: percentage(submission.score, submission.total),
			voided: submission.voided,
			submittedAt: submission.submittedAt,
		})),
	};
}

module.exports = { mySubmissionResponse, quizReportResponse };
