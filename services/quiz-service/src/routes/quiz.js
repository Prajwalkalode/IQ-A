const express = require('express');
const quizAssignmentRepository = require('../repositories/quizAssignmentRepository');
const quizSessionRepository = require('../repositories/quizSessionRepository');
const {
	quizAssignmentSchema,
	quizAssignmentRequestSchema,
	quizSessionSchema,
	quizSessionUpdateSchema,
} = require('../schemas/quizSchemas');
const internalOnly = require('../middleware/internalOnly');
const requireRole = require('../middleware/requireRole');
const verifyToken = require('../middleware/verifyToken');
const {
	countQuestions,
	getQuestionsByIds,
	getRandomQuestions,
} = require('../clients/questionClient');
const identityClient = require('../clients/identityClient');
const {
	assignmentListResponse,
	assignmentResponse,
	isDuplicateKeyError,
	isValidationError,
	normalize,
	questionSnapshots,
	quizSessionResponse,
	sendRouteError,
} = require('../services/quizPresentation');

const router = express.Router();
function requireOrganizationScopeForAdmins(req, res, next) {
	if (req.user.role === 'org_admin' && !req.user.organizationId) {
		return res.status(403).json({ error: 'Organization scope is required' });
	}
	return next();
}

const quizManager = [
	verifyToken,
	requireRole('admin', 'org_admin', 'teacher'),
	requireOrganizationScopeForAdmins,
];
const studentOnly = [verifyToken, requireRole('student')];

function userCanAccessOrganization(user, organizationId) {
	if (user.role === 'admin') return true;
	if (user.role === 'org_admin') {
		return Boolean(user.organizationId) && user.organizationId === organizationId;
	}
	return user.organizationId
		? user.organizationId === organizationId
		: !organizationId;
}

function userCanManageSession(user, session) {
	if (!userCanAccessOrganization(user, session.organizationId)) return false;
	return user.role !== 'teacher' || session.createdBy === user.email;
}

function teacherDoesNotOwnSession(user, session) {
	return user.role === 'teacher' && session.createdBy !== user.email;
}

function snapshotVersion(session) {
	return session.questionSnapshotVersion || 0;
}

function assignmentSnapshotVersion(assignment) {
	return assignment.questionSnapshotVersion || 0;
}

async function snapshotsForSession(session) {
	if (Array.isArray(session.questionSnapshots)) {
		return session.questionSnapshots;
	}
	if (Array.isArray(session.questionIds)) {
		const questions = await getQuestionsByIds(
			session.questionIds,
			session.organizationId,
		);
		if (questions.length === session.questionCount) {
			return questionSnapshots(questions);
		}
	}
	throw new Error(`Quiz ${session.quizId} has no recoverable question snapshot`);
}

async function synchronizeAssignmentSnapshot(assignment, session) {
	const version = snapshotVersion(session);
	if (assignmentSnapshotVersion(assignment) >= version) {
		return assignment;
	}

	const snapshots = await snapshotsForSession(session);
	const updated = await quizAssignmentRepository.updateQuestions(
		assignment.quizId,
		assignment.studentEmail,
		snapshots,
		version,
	);
	if (updated) {
		return updated;
	}

	const current = await quizAssignmentRepository.findByQuizAndStudent(
		assignment.quizId,
		assignment.studentEmail,
	);
	if (!current || assignmentSnapshotVersion(current) < version) {
		throw new Error(
			`Failed to synchronize question snapshot for ${assignment.quizId}/${assignment.studentEmail}`,
		);
	}
	return current;
}

async function reconcileQuizSnapshots(quizId, initialSession) {
	let session = initialSession;
	for (let attempt = 0; attempt < 3; attempt += 1) {
		const version = snapshotVersion(session);
		const assignments = await quizAssignmentRepository.listByQuiz(quizId);
		for (const assignment of assignments) {
			if (assignmentSnapshotVersion(assignment) < version) {
				await synchronizeAssignmentSnapshot(assignment, session);
			}
		}

		if ((session.questionSnapshotsSyncedVersion || 0) >= version) {
			return session;
		}
		const synchronized = await quizSessionRepository.markQuestionSnapshotSynced(
			quizId,
			version,
		);
		if (synchronized) {
			return synchronized;
		}
		session = await quizSessionRepository.findByQuizId(quizId);
		if (!session) {
			throw new Error(`Quiz ${quizId} was deleted during snapshot reconciliation`);
		}
	}
	throw new Error(`Quiz ${quizId} changed repeatedly during snapshot reconciliation`);
}

function requestedOrganizationScope(query) {
	return typeof query.organizationId === 'string' && query.organizationId.trim()
		? normalize(query.organizationId)
		: undefined;
}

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

router.get('/:quizId', ...quizManager, async (req, res) => {
	try {
		const session = await quizSessionRepository.findByQuizId(
			normalize(req.params.quizId),
		);
		if (!session || !userCanManageSession(req.user, session)) {
			return res.status(404).json({ error: 'Quiz not found' });
		}

		return res.status(200).json(quizSessionResponse(session));
	} catch (error) {
		return sendRouteError(res, error, 'Failed to retrieve quiz');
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

router.post('/:quizId/snapshots/reconcile', ...quizManager, async (req, res) => {
	try {
		const quizId = normalize(req.params.quizId);
		const session = await quizSessionRepository.findByQuizId(quizId);
		if (!session || !userCanManageSession(req.user, session)) {
			return res.status(404).json({ error: 'Quiz not found' });
		}
		const reconciledSession = await reconcileQuizSnapshots(quizId, session);
		return res.status(200).json({
			quizId,
			questionSnapshotVersion: snapshotVersion(reconciledSession),
			synchronized: true,
		});
	} catch (error) {
		return sendRouteError(res, error, 'Failed to reconcile quiz snapshots');
	}
});

router.delete('/:quizId', ...quizManager, async (req, res) => {
	try {
		const quizId = normalize(req.params.quizId);
		const session = await quizSessionRepository.findByQuizId(quizId);
		if (!session || !userCanAccessOrganization(req.user, session.organizationId)) {
			return res.status(404).json({ error: 'Quiz not found' });
		}
		if (teacherDoesNotOwnSession(req.user, session)) {
			return res.status(403).json({ error: 'Forbidden' });
		}

		const hasAssignments = await quizAssignmentRepository.existsByQuiz(quizId);
		if (hasAssignments) {
			return res.status(409).json({
				error: 'Quiz has student attempts; deactivate it instead',
			});
		}

		await quizSessionRepository.deleteByQuizId(quizId);
		return res.status(200).json({ message: 'Quiz deleted' });
	} catch (error) {
		return sendRouteError(res, error, 'Failed to delete quiz');
	}
});

module.exports = router;
