module.exports = function registerRoutes(router, context) {
	const {
		quizSessionRepository,
		quizSessionSchema,
		quizSessionUpdateSchema,
		getAnswersByIds,
		getQuestionsByIds,
		isDuplicateKeyError,
		normalize,
		questionSnapshots,
		createEncryptedAnswerKey,
		quizSessionResponse,
		sendRouteError,
		quizManager,
		userCanAccessOrganization,
		teacherDoesNotOwnSession,
		snapshotVersion,
		reconcileQuizSnapshots,
	} = context;

	router.post('/', ...quizManager, async (req, res) => {
		try {
			const body = req.body || {};
			const session = quizSessionSchema.parse({
				quizId: normalize(body.quizId),
				questionCount: body.questionCount,
				revealScore: body.revealScore,
				topic: normalize(body.topic) || undefined,
				questionIds: body.questionIds,
				createdBy: req.user.email,
				createdByName: req.user.name || req.user.email,
				organizationId: req.user.organizationId,
			});

			const selectedQuestions = await getQuestionsByIds(
				session.questionIds,
				session.organizationId,
			);
			if (selectedQuestions.length !== session.questionCount) {
				return res.status(422).json({ error: 'Some selected questions are unavailable' });
			}
			if (
				session.topic &&
				selectedQuestions.some((question) => normalize(question.topic) !== session.topic)
			) {
				return res.status(422).json({
					error: 'Selected questions must match the selected subject',
				});
			}

			const answers = await getAnswersByIds(session.questionIds, session.organizationId);
			const encryptedAnswerKey = await createEncryptedAnswerKey({
				quizId: session.quizId,
				version: 1,
				answers,
			});
			const createdSession = await quizSessionRepository.createWithAnswerKey(
				session,
				encryptedAnswerKey,
			);
			return res.status(201).json(quizSessionResponse(createdSession));
		} catch (error) {
			if (isDuplicateKeyError(error)) {
				return res.status(409).json({ error: 'Quiz ID already exists' });
			}

			return sendRouteError(res, error, 'Failed to create quiz');
		}
	});

	router.get('/', ...quizManager, async (req, res) => {
		try {
			let sessions;
			if (req.user.role === 'admin') {
				sessions = await quizSessionRepository.listAll();
			} else if (req.user.role === 'org_admin') {
				sessions = await quizSessionRepository.listByOrganization(
					req.user.organizationId,
				);
			} else {
				sessions = (await quizSessionRepository.listByCreator(req.user.email)).filter(
					(session) => session.organizationId === req.user.organizationId,
				);
			}
			return res.status(200).json(sessions.map(quizSessionResponse));
		} catch (error) {
			return sendRouteError(res, error, 'Failed to list quizzes');
		}
	});

	router.patch('/:quizId', ...quizManager, async (req, res) => {
		try {
			const quizId = normalize(req.params.quizId);
			const session = await quizSessionRepository.findByQuizId(quizId);
			if (!session || !userCanAccessOrganization(req.user, session.organizationId)) {
				return res.status(404).json({ error: 'Quiz not found' });
			}
			if (teacherDoesNotOwnSession(req.user, session)) {
				return res.status(403).json({ error: 'Forbidden' });
			}

			const updates = {};
			for (const field of ['revealScore', 'isActive', 'questionIds']) {
				if (Object.prototype.hasOwnProperty.call(req.body || {}, field)) {
					updates[field] = req.body[field];
				}
			}

			if (Object.keys(updates).length) {
				const validatedUpdates = quizSessionUpdateSchema.parse(updates);
				const questionIds = validatedUpdates.questionIds || session.questionIds;
				if (!Array.isArray(questionIds)) {
					return res.status(409).json({
						error: 'Select teacher-created questions before updating this quiz',
					});
				}
				if (questionIds.length !== session.questionCount) {
					return res.status(400).json({
						error: 'questionIds must match the quiz question count',
					});
				}

				const selectedQuestions = await getQuestionsByIds(
					questionIds,
					session.organizationId,
				);
				if (
					selectedQuestions.length !== session.questionCount ||
					(session.topic &&
						selectedQuestions.some(
							(question) => normalize(question.topic) !== session.topic,
						))
				) {
					return res.status(422).json({
						error: 'Selected questions must be available and match the quiz subject',
					});
				}
				const questionIdsChanged =
					JSON.stringify(questionIds) !== JSON.stringify(session.questionIds || []);
				if (questionIdsChanged) {
					validatedUpdates.questionSnapshotVersion = snapshotVersion(session) + 1;
					validatedUpdates.questionSnapshots = questionSnapshots(selectedQuestions);
				}

				const answerKeyVersion = (session.answerKeyVersion || 0) + 1;
				const answers = await getAnswersByIds(questionIds, session.organizationId);
				const encryptedAnswerKey = await createEncryptedAnswerKey({
					quizId,
					version: answerKeyVersion,
					answers,
				});
				let updatedSession = await quizSessionRepository.updateWithAnswerKey(
					session,
					validatedUpdates,
					encryptedAnswerKey,
				);
				if (!updatedSession) {
					return res.status(409).json({ error: 'Quiz changed; retry the update' });
				}
				updatedSession = await reconcileQuizSnapshots(quizId, updatedSession);
				return res.status(200).json(quizSessionResponse(updatedSession));
			}
			const currentSession =
				snapshotVersion(session) > (session.questionSnapshotsSyncedVersion || 0)
					? await reconcileQuizSnapshots(quizId, session)
					: session;
			return res.status(200).json(quizSessionResponse(currentSession));
		} catch (error) {
			return sendRouteError(res, error, 'Failed to update quiz');
		}
	});
};
