module.exports = function registerRoutes(router, context) {
	const {
		quizAssignmentRepository,
		quizSessionRepository,
		quizAssignmentRequestSchema,
		internalOnly,
		getQuestionsByIds,
		getRandomQuestions,
		identityClient,
		assignmentListResponse,
		isDuplicateKeyError,
		isValidationError,
		normalize,
		questionSnapshots,
		sendRouteError,
		quizManager,
		studentOnly,
		userCanManageSession,
		snapshotVersion,
		synchronizeAssignmentSnapshot,
		requestedOrganizationScope,
	} = context;

	router.get('/internal/assignment', internalOnly, async (req, res) => {
		try {
			const quizId = normalize(req.query.quizId);
			const studentEmail = normalize(req.query.studentEmail);
			if (!quizId || !studentEmail) {
				return res.status(400).json({ error: 'quizId and studentEmail are required' });
			}

			let assignment = await quizAssignmentRepository.findByQuizAndStudent(
				quizId,
				studentEmail,
			);
			if (!assignment) {
				return res.status(404).json({ error: 'Assignment not found' });
			}
			const requestedScope = requestedOrganizationScope(req.query);
			if (assignment.organizationId !== requestedScope) {
				return res.status(404).json({ error: 'Assignment not found' });
			}

			const session = await quizSessionRepository.findByQuizId(quizId);
			if (
				!session ||
				session.organizationId !== assignment.organizationId
			) {
				return res.status(404).json({ error: 'Assignment not found' });
			}
			assignment = await synchronizeAssignmentSnapshot(assignment, session);

			let assignedByName =
				assignment.assignedByName ||
				session.createdByName ||
				null;
			if (!assignedByName || assignedByName.includes('@')) {
				try {
					const teachers = await identityClient.resolveTeacherNames(
						[session.createdBy],
						session.organizationId,
					);
					assignedByName =
						teachers.find((teacher) => normalize(teacher.email) === normalize(session.createdBy))?.name ||
						null;
				} catch (error) {
					console.error('Failed to resolve assigned teacher name', error);
				}
			}
			return res.status(200).json({
				quizId: assignment.quizId,
				studentEmail: assignment.studentEmail,
				status: assignment.status,
				questionIds: assignment.questions.map(({ questionId }) => questionId),
				organizationId: assignment.organizationId,
				revealScore: session.revealScore,
				assignedByName:
					assignedByName && !assignedByName.includes('@')
						? assignedByName
						: null,
				assignedByEmail:
					assignment.assignedByEmail ||
					session.createdBy,
			});
		} catch (error) {
			return sendRouteError(res, error, 'Failed to retrieve quiz assignment');
		}
	});

	router.post('/internal/assignment/complete', internalOnly, async (req, res) => {
		try {
			const quizId = normalize(req.body && req.body.quizId);
			const studentEmail = normalize(req.body && req.body.studentEmail);
			if (!quizId || !studentEmail) {
				return res.status(400).json({ error: 'quizId and studentEmail are required' });
			}

			const assignment = await quizAssignmentRepository.findByQuizAndStudent(
				quizId,
				studentEmail,
			);
			const session = await quizSessionRepository.findByQuizId(quizId);
			const requestedOrganizationId =
				typeof req.body.organizationId === 'string' &&
				req.body.organizationId.trim()
					? normalize(req.body.organizationId)
					: undefined;
			if (
				!assignment ||
				!session ||
				assignment.organizationId !== session.organizationId ||
				assignment.organizationId !== requestedOrganizationId
			) {
				return res.status(409).json({
					error: 'Assignment not found or already completed',
				});
			}
			const completed = await quizAssignmentRepository.complete(
				quizId,
				studentEmail,
				assignment.organizationId,
			);
			if (!completed) {
				return res.status(409).json({
					error: 'Assignment not found or already completed',
				});
			}

			return res.status(200).json({ quizId: completed.quizId, status: completed.status });
		} catch (error) {
			return sendRouteError(res, error, 'Failed to complete quiz assignment');
		}
	});

	router.get('/assignments/mine', ...studentOnly, async (req, res) => {
		try {
			const storedAssignments = await quizAssignmentRepository.listByStudent(
				normalize(req.user.email),
			);
			const sessionCache = new Map();
			const assignments = [];
			const unresolvedEmails = new Set();
			for (const assignment of storedAssignments) {
				if (assignment.organizationId !== req.user.organizationId) continue;
				const session = await quizSessionRepository.findByQuizId(assignment.quizId);
				if (!session || session.organizationId !== req.user.organizationId) continue;
				sessionCache.set(assignment.quizId, session);
				assignments.push(assignment);
				if (!assignment.assignedByName || assignment.assignedByName.includes('@')) {
					if (session?.createdBy) {
						unresolvedEmails.add(normalize(session.createdBy));
					}
				}
			}
			let teacherNames = new Map();
			if (unresolvedEmails.size) {
				try {
					const teachers = await identityClient.resolveTeacherNames(
						[...unresolvedEmails],
						req.user.organizationId,
					);
					teacherNames = new Map(
						teachers
							.filter((teacher) => typeof teacher.email === 'string' && typeof teacher.name === 'string')
							.map((teacher) => [normalize(teacher.email), teacher.name]),
					);
				} catch (error) {
					console.error('Failed to resolve assignment teacher names', error);
				}
			}
			const responses = await Promise.all(
				assignments.map(async (assignment) => {
					let session = sessionCache.get(assignment.quizId);
					if (session === undefined) {
						session = await quizSessionRepository.findByQuizId(assignment.quizId);
						sessionCache.set(assignment.quizId, session);
					}
					const response = assignmentListResponse(assignment, session);
					if (
						(!response.assignedByName ||
							response.assignedByName.includes('@')) &&
						response.assignedByEmail
					) {
						response.assignedByName =
							teacherNames.get(normalize(response.assignedByEmail)) ||
							'Unknown teacher';
					}
					return response;
				}),
			);
			return res.status(200).json(responses);
		} catch (error) {
			return sendRouteError(res, error, 'Failed to list student assignments');
		}
	});

	router.post('/:quizId/assign', ...quizManager, async (req, res) => {
		try {
			const quizId = normalize(req.params.quizId);
			const session = await quizSessionRepository.findByQuizId(quizId);
			if (!session || !userCanManageSession(req.user, session)) {
				return res.status(404).json({ error: 'Quiz not found' });
			}
			if (!session.isActive) {
				return res.status(409).json({ error: 'Inactive quizzes cannot be assigned' });
			}

			const { studentEmails = [], groupIds = [] } = quizAssignmentRequestSchema.parse(req.body || {});
			if (groupIds.length && !session.organizationId) {
				return res.status(403).json({ error: 'Organization scope is required for group assignments' });
			}
			const groupMembers = groupIds.length
				? await identityClient.resolveGroupMembers(groupIds, session.organizationId)
				: [];
			const recipients = [...new Set([...studentEmails, ...groupMembers])];
			if (!recipients.length) {
				return res.status(422).json({ error: 'Selected groups have no students to assign' });
			}
			const registeredEmails = new Set();
			for (let index = 0; index < recipients.length; index += 100) {
				const batch = recipients.slice(index, index + 100);
				const registeredBatch = await identityClient.verifyStudentEmails(
					batch,
					req.headers.authorization,
					session.organizationId,
				);
				registeredBatch.forEach((email) => registeredEmails.add(email));
			}
			if (recipients.some((email) => !registeredEmails.has(email))) {
				return res.status(422).json({
					error: 'One or more selected students are not registered',
				});
			}

			let snapshots = session.questionSnapshots;
			if (!Array.isArray(snapshots)) {
				let questions;
				const hasSelectedQuestions = Array.isArray(session.questionIds);
				if (session.questionIds) {
					questions = await getQuestionsByIds(
						session.questionIds,
						session.organizationId,
					);
				} else {
					const randomResult = await getRandomQuestions(
						session.questionCount,
						session.topic,
						session.organizationId,
					);
					questions = randomResult.questions;
				}
				if (
					questions.length !== session.questionCount ||
					(hasSelectedQuestions &&
						session.topic &&
						questions.some((question) => normalize(question.topic) !== session.topic))
				) {
					return res.status(409).json({ error: 'Quiz questions are no longer available' });
				}
				snapshots = questionSnapshots(questions);
			}
			const assigned = [];
			const alreadyAssigned = [];
			for (let index = 0; index < recipients.length; index += 25) {
				const batchResults = await Promise.all(
					recipients.slice(index, index + 25).map(async (studentEmail) => {
						try {
							await quizAssignmentRepository.create({
								quizId,
								studentEmail,
								organizationId: session.organizationId,
								questions: snapshots,
								questionSnapshotVersion: snapshotVersion(session),
								assignedByEmail: req.user.email,
								assignedByName: req.user.name || req.user.email,
							});
							return { studentEmail, assigned: true };
						} catch (error) {
							if (!isDuplicateKeyError(error)) throw error;
							return { studentEmail, assigned: false };
						}
					}),
				);
				for (const result of batchResults) {
					(result.assigned ? assigned : alreadyAssigned).push(result.studentEmail);
				}
			}

			const latestSession = await quizSessionRepository.findByQuizId(quizId);
			if (!latestSession) {
				return res.status(404).json({ error: 'Quiz not found' });
			}
			for (const studentEmail of recipients) {
				const assignment = await quizAssignmentRepository.findByQuizAndStudent(
					quizId,
					studentEmail,
				);
				if (assignment) {
					await synchronizeAssignmentSnapshot(assignment, latestSession);
				}
			}

			return res.status(assigned.length ? 201 : 200).json({
				quizId,
				assigned,
				alreadyAssigned,
			});
		} catch (error) {
			if (error.name === 'IdentityServiceError' && error.status === 404) {
				return res.status(404).json({ error: 'One or more groups were not found' });
			}
			if (isValidationError(error)) {
				return res.status(400).json({ error: error.message });
			}
			return sendRouteError(res, error, 'Failed to assign quiz');
		}
	});
};
