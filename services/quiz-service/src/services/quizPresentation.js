const { ZodError } = require('zod');

function normalize(value) {
	return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function isDuplicateKeyError(error) {
	return (
		error &&
		(error.name === 'ConditionalCheckFailedException' || error.code === 11000)
	);
}

function isValidationError(error) {
	return error instanceof ZodError;
}

function sendRouteError(res, error, context) {
	if (error && error.upstream) {
		return res.status(502).json({
			error:
				error.name === 'IdentityServiceError'
					? 'Identity service unavailable'
					: 'Question service unavailable',
		});
	}
	if (isValidationError(error)) {
		return res.status(400).json({ error: error.message });
	}
	console.error(context, error);
	return res.status(500).json({ error: 'Internal server error' });
}

function assignmentResponse(assignment) {
	return {
		quizId: assignment.quizId,
		questionCount: assignment.questions.length,
		status: assignment.status,
		questions: assignment.questions.map(({ questionId, text, options }) => ({
			questionId,
			text,
			options,
		})),
	};
}

function assignmentListResponse(assignment, session = null) {
	const assignedByName =
		assignment.assignedByName ||
		session?.createdByName ||
		assignment.assignedByEmail ||
		session?.createdBy ||
		null;
	const assignedByEmail =
		assignment.assignedByEmail ||
		session?.createdBy ||
		null;
	return {
		quizId: assignment.quizId,
		questionCount: assignment.questions.length,
		status: assignment.status,
		createdAt: assignment.createdAt,
		startedAt: assignment.startedAt,
		assignedByName: assignedByName || 'Unknown teacher',
		assignedByEmail,
	};
}

function quizSessionResponse(session) {
	const response = { ...session };
	delete response.questionSnapshotVersion;
	delete response.questionSnapshots;
	delete response.questionSnapshotsSyncedVersion;
	return response;
}

function questionSnapshots(questions) {
	return questions.map(({ _id, text, options }) => ({
		questionId: String(_id),
		text,
		options,
	}));
}

module.exports = {
	assignmentListResponse,
	assignmentResponse,
	isDuplicateKeyError,
	isValidationError,
	normalize,
	questionSnapshots,
	quizSessionResponse,
	sendRouteError,
};
