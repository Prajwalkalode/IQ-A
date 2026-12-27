module.exports = function registerRoutes(router, context) {
	const {
		submissionRepository,
		quizClient,
		questionClient,
		gradeAnswers,
		percentage,
		normalize,
		validateSubmissionBody,
		studentOnly,
		sendError,
	} = context;

	router.post('/', ...studentOnly, async (req, res) => {
		try {
			const body = req.body || {};
			const validationError = validateSubmissionBody(body);
			if (validationError) {
				return res.status(400).json({ error: validationError });
			}

			const quizId = normalize(body.quizId);
			const studentEmail = normalize(req.user.email);
			const existingSubmission = await submissionRepository.findByQuizAndStudent(
				quizId,
				studentEmail,
			);
			if (
				existingSubmission &&
				existingSubmission.organizationId === req.user.organizationId
			) {
				return res.status(409).json({ error: 'Already submitted' });
			}

			const assignment = await quizClient.getAssignment(
				quizId,
				studentEmail,
				req.user.organizationId,
			);
			if (!assignment) {
				return res.status(404).json({ error: 'Quiz not started' });
			}
			if (assignment.organizationId !== req.user.organizationId) {
				return res.status(404).json({ error: 'Quiz not started' });
			}
			if (assignment.status === 'completed') {
				return res.status(409).json({ error: 'Quiz already completed' });
			}

			const assignedIds = assignment.questionIds;
			const assignedIdSet = new Set(assignedIds);
			const offendingIds = body.answers
				.map(({ questionId }) => questionId)
				.filter((questionId) => !assignedIdSet.has(questionId));
			if (offendingIds.length) {
				return res.status(400).json({
					error: 'Answers include questions not assigned to this quiz',
					offendingIds,
				});
			}

			const answersById = new Map(
				body.answers.map(({ questionId, selectedIndex }) => [questionId, selectedIndex]),
			);
			const answerKey = await questionClient.getAnswers(
				assignedIds,
				assignment.organizationId,
			);
			const graded = gradeAnswers(assignedIds, answersById, answerKey);
			const { results, score, voided } = graded;

			const submissionData = {
				quizId,
				studentEmail,
				organizationId: assignment.organizationId,
				results,
				score,
				total: results.length,
				voided,
			};

			let submission;
			try {
				submission = await submissionRepository.create(submissionData);
			} catch (error) {
				if (
					error &&
					(error.name === 'ConditionalCheckFailedException' || error.code === 11000)
				) {
					return res.status(409).json({ error: 'Already submitted' });
				}
				throw error;
			}

			try {
				await quizClient.completeAssignment(
					quizId,
					studentEmail,
					assignment.organizationId,
				);
			} catch (error) {
				console.error('Failed to complete quiz assignment after submission', error);
			}

			const response = {
				message: 'Submitted',
				submittedAt: submission.submittedAt,
			};
			if (assignment.revealScore) {
				response.score = score;
				response.total = results.length;
				response.percentage = percentage(score, results.length);
			}

			return res.status(201).json(response);
		} catch (error) {
			return sendError(res, error, 'Failed to submit quiz answers');
		}
	});
};
