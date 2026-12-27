module.exports = function registerRoutes(router, context) {
	const {
		quizAssignmentRepository,
		quizSessionRepository,
		quizAssignmentSchema,
		internalOnly,
		getQuestionsByIds,
		getRandomQuestions,
		assignmentResponse,
		isDuplicateKeyError,
		normalize,
		questionSnapshots,
		sendRouteError,
		studentOnly,
		userCanAccessOrganization,
		snapshotVersion,
		synchronizeAssignmentSnapshot,
	} = context;

	router.get('/internal/session', internalOnly, async (req, res) => {
		try {
			const quizId = normalize(req.query.quizId);
			if (!quizId) {
				return res.status(400).json({ error: 'quizId is required' });
			}

			const session = await quizSessionRepository.findByQuizId(quizId);
			if (!session) {
				return res.status(404).json({ error: 'Quiz not found' });
			}

			return res.status(200).json({
				quizId: session.quizId,
				createdBy: session.createdBy,
				organizationId: session.organizationId,
				questionCount: session.questionCount,
				revealScore: session.revealScore,
				isActive: session.isActive,
			});
		} catch (error) {
			return sendRouteError(res, error, 'Failed to retrieve quiz session');
		}
	});

	router.post('/:quizId/start', ...studentOnly, async (req, res) => {
		try {
			const quizId = normalize(req.params.quizId);
			const session = await quizSessionRepository.findByQuizId(quizId);
			if (!session || !userCanAccessOrganization(req.user, session.organizationId)) {
				return res.status(404).json({ error: 'Quiz not found' });
			}
			if (!session.isActive) {
				return res.status(403).json({ error: 'Quiz is not active' });
			}

			const studentEmail = normalize(req.user.email);
			let existingAssignment =
				await quizAssignmentRepository.findByQuizAndStudent(quizId, studentEmail);
			if (existingAssignment && existingAssignment.organizationId !== session.organizationId) {
				return res.status(404).json({ error: 'Quiz not found' });
			}
			if (existingAssignment) {
				const currentSession = await quizSessionRepository.findByQuizId(quizId);
				if (
					!currentSession ||
					!userCanAccessOrganization(req.user, currentSession.organizationId)
				) {
					return res.status(404).json({ error: 'Quiz not found' });
				}
				existingAssignment = await synchronizeAssignmentSnapshot(
					existingAssignment,
					currentSession,
				);
				if (existingAssignment.status === 'completed') {
					return res.status(409).json({ error: 'Quiz already completed' });
				}

				const startedAssignment = existingAssignment.startedAt
					? existingAssignment
					: await quizAssignmentRepository.markStarted(quizId, studentEmail);
				return res.status(200).json(
					assignmentResponse(startedAssignment || existingAssignment),
				);
			}

			let assignedQuestions = session.questionSnapshots;
			if (!Array.isArray(assignedQuestions)) {
				let questions;
				if (session.questionIds) {
					const selectedQuestions = await getQuestionsByIds(
						session.questionIds,
						session.organizationId,
					);
					if (
						selectedQuestions.length !== session.questionCount ||
						(session.topic &&
							selectedQuestions.some((question) => normalize(question.topic) !== session.topic))
					) {
						return res.status(409).json({
							error: 'Selected questions are no longer available',
						});
					}
					questions = selectedQuestions;
				} else {
					const randomResult = await getRandomQuestions(
						session.questionCount,
						session.topic,
						session.organizationId,
					);
					if (Object.prototype.hasOwnProperty.call(randomResult, 'available')) {
						return res.status(409).json({
							error: 'Not enough questions available right now',
						});
					}
					questions = randomResult.questions;
				}
				assignedQuestions = questionSnapshots(questions);
			}
			const assignment = quizAssignmentSchema.parse({
				quizId,
				studentEmail,
				organizationId: session.organizationId,
				questions: assignedQuestions,
				questionSnapshotVersion: snapshotVersion(session),
				startedAt: new Date(),
			});

			try {
				let createdAssignment = await quizAssignmentRepository.create(assignment);
				const latestSession = await quizSessionRepository.findByQuizId(quizId);
				if (!latestSession) {
					return res.status(404).json({ error: 'Quiz not found' });
				}
				createdAssignment = await synchronizeAssignmentSnapshot(
					createdAssignment,
					latestSession,
				);
				return res.status(201).json(assignmentResponse(createdAssignment));
			} catch (error) {
				if (!isDuplicateKeyError(error)) {
					throw error;
				}

				const concurrentAssignment =
					await quizAssignmentRepository.findByQuizAndStudent(quizId, studentEmail);
				if (!concurrentAssignment) {
					throw error;
				}
				if (concurrentAssignment.status === 'completed') {
					return res.status(409).json({ error: 'Quiz already completed' });
				}

				const currentAssignment = await synchronizeAssignmentSnapshot(
					concurrentAssignment,
					session,
				);
				return res.status(200).json(assignmentResponse(currentAssignment));
			}
		} catch (error) {
			return sendRouteError(res, error, 'Failed to start quiz');
		}
	});
};
