module.exports = function registerRoutes(router, context) {
	const {
		submissionRepository,
		quizClient,
		normalize,
		mySubmissionResponse,
		studentOnly,
		sendError,
	} = context;

	router.get('/quiz/:quizId/mine', ...studentOnly, async (req, res) => {
		try {
			const quizId = normalize(req.params.quizId);
			const studentEmail = normalize(req.user.email);
			const submission = await submissionRepository.findByQuizAndStudent(
				quizId,
				studentEmail,
			);
			if (!submission || submission.organizationId !== req.user.organizationId) {
				return res.status(404).json({ error: 'Submission not found' });
			}

			const assignment = await quizClient.getAssignment(
				quizId,
				studentEmail,
				req.user.organizationId,
			);
			return res.status(200).json(mySubmissionResponse(submission, assignment));
		} catch (error) {
			return sendError(res, error, 'Failed to retrieve student submission');
		}
	});
};
