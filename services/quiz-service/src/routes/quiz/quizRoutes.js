module.exports = function registerRoutes(router, context) {
	const {
		quizSessionRepository,
		quizSessionSchema,
		quizSessionUpdateSchema,
		countQuestions,
		getQuestionsByIds,
		isDuplicateKeyError,
		normalize,
		questionSnapshots,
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

			if (session.questionIds) {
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
			} else {
				const available = await countQuestions(session.topic, session.organizationId);
				if (available < session.questionCount) {
					return res.status(422).json({
						error: 'Not enough questions available',
						requested: session.questionCount,
						available,
					});
				}
			}

			const createdSession = await quizSessionRepository.create(session);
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
				let snapshots;
				if (validatedUpdates.questionIds) {
					if (validatedUpdates.questionIds.length !== session.questionCount) {
						return res.status(400).json({
							error: 'questionIds must match the quiz question count',
						});
					}
					const selectedQuestions = await getQuestionsByIds(
						validatedUpdates.questionIds,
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
					snapshots = questionSnapshots(selectedQuestions);
				}
				let updatedSession;
				const questionIdsChanged = snapshots && JSON.stringify(validatedUpdates.questionIds) !==
					JSON.stringify(session.questionIds || []);
				if (questionIdsChanged) {
					const version = snapshotVersion(session) + 1;
					updatedSession = await quizSessionRepository.update(
						quizId,
						{
							...validatedUpdates,
							questionSnapshotVersion: version,
							questionSnapshots: snapshots,
						},
						session.__v || 0,
					);
					if (!updatedSession) {
						return res.status(409).json({ error: 'Quiz changed; retry the update' });
					}
					updatedSession = await reconcileQuizSnapshots(quizId, updatedSession);
				} else {
					updatedSession = await quizSessionRepository.update(quizId, validatedUpdates);
					if (!updatedSession) {
						return res.status(404).json({ error: 'Quiz not found' });
					}
					if (
						snapshotVersion(updatedSession) >
						(updatedSession.questionSnapshotsSyncedVersion || 0)
					) {
						updatedSession = await reconcileQuizSnapshots(quizId, updatedSession);
					}
				}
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
