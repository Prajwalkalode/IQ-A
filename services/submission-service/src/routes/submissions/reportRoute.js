module.exports = function registerRoutes(router, context) {
	const {
		submissionRepository,
		quizClient,
		normalize,
		quizReportResponse,
		quizManager,
		sendError,
	} = context;

	router.get('/quiz/:quizId', ...quizManager, async (req, res) => {
		try {
			const quizId = normalize(req.params.quizId);
			const session = await quizClient.getSession(quizId);
			if (!session) {
				return res.status(404).json({ error: 'Quiz not found' });
			}
			if (
				req.user.role !== 'admin' &&
				session.organizationId !== req.user.organizationId
			) {
				return res.status(404).json({ error: 'Quiz not found' });
			}
			if (
				req.user.role === 'teacher' &&
				normalize(session.createdBy) !== normalize(req.user.email)
			) {
				return res.status(403).json({ error: 'Forbidden' });
			}

			const submissions = await submissionRepository.listByQuiz(
				quizId,
				session.organizationId,
			);
			return res.status(200).json(quizReportResponse(quizId, submissions));
		} catch (error) {
			return sendError(res, error, 'Failed to retrieve quiz submissions');
		}
	});
};
