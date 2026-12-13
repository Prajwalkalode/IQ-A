const express = require('express');
const { ZodError } = require('zod');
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

const router = express.Router();
const quizManager = [verifyToken, requireRole('admin', 'teacher')];
const studentOnly = [verifyToken, requireRole('student')];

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

function questionSnapshots(questions) {
	return questions.map(({ _id, text, options }) => ({
		questionId: String(_id),
		text,
		options,
	}));
}

router.get('/internal/assignment', internalOnly, async (req, res) => {
	try {
		const quizId = normalize(req.query.quizId);
		const studentEmail = normalize(req.query.studentEmail);
		if (!quizId || !studentEmail) {
			return res.status(400).json({ error: 'quizId and studentEmail are required' });
		}

		const assignment = await quizAssignmentRepository.findByQuizAndStudent(
			quizId,
			studentEmail,
		);
		if (!assignment) {
			return res.status(404).json({ error: 'Assignment not found' });
		}

		const session = await quizSessionRepository.findByQuizId(quizId);
		if (!session) {
			return res.status(404).json({ error: 'Assignment not found' });
		}

		let assignedByName =
			assignment.assignedByName ||
			session.createdByName ||
			null;
		if (!assignedByName || assignedByName.includes('@')) {
			try {
				const teachers = await identityClient.resolveTeacherNames([session.createdBy]);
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

		const assignment = await quizAssignmentRepository.complete(quizId, studentEmail);
		if (!assignment) {
			return res.status(409).json({
				error: 'Assignment not found or already completed',
			});
		}

		return res.status(200).json({ quizId: assignment.quizId, status: assignment.status });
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
		});

		if (session.questionIds) {
			const selectedQuestions = await getQuestionsByIds(session.questionIds);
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
			const available = await countQuestions(session.topic);
			if (available < session.questionCount) {
				return res.status(422).json({
					error: 'Not enough questions available',
					requested: session.questionCount,
					available,
				});
			}
		}

		const createdSession = await quizSessionRepository.create(session);
		return res.status(201).json(createdSession);
	} catch (error) {
		if (isDuplicateKeyError(error)) {
			return res.status(409).json({ error: 'Quiz ID already exists' });
		}

		return sendRouteError(res, error, 'Failed to create quiz');
	}
});

router.get('/assignments/mine', ...studentOnly, async (req, res) => {
	try {
		const assignments = await quizAssignmentRepository.listByStudent(
			normalize(req.user.email),
		);
		const sessionCache = new Map();
		const unresolvedEmails = new Set();
		for (const assignment of assignments) {
			if (!assignment.assignedByName || assignment.assignedByName.includes('@')) {
				const session = await quizSessionRepository.findByQuizId(assignment.quizId);
				sessionCache.set(assignment.quizId, session);
				if (session?.createdBy) {
					unresolvedEmails.add(normalize(session.createdBy));
				}
			}
		}
		let teacherNames = new Map();
		if (unresolvedEmails.size) {
			try {
				const teachers = await identityClient.resolveTeacherNames([...unresolvedEmails]);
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
		const sessions =
			req.user.role === 'admin'
				? await quizSessionRepository.listAll()
				: await quizSessionRepository.listByCreator(req.user.email);
		return res.status(200).json(sessions);
	} catch (error) {
		return sendRouteError(res, error, 'Failed to list quizzes');
	}
});

router.post('/:quizId/assign', ...quizManager, async (req, res) => {
	try {
		const quizId = normalize(req.params.quizId);
		const session = await quizSessionRepository.findByQuizId(quizId);
		if (!session || (req.user.role !== 'admin' && session.createdBy !== req.user.email)) {
			return res.status(404).json({ error: 'Quiz not found' });
		}
		if (!session.isActive) {
			return res.status(409).json({ error: 'Inactive quizzes cannot be assigned' });
		}

		const { studentEmails } = quizAssignmentRequestSchema.parse(req.body || {});
		const registeredEmails = new Set(
			await identityClient.verifyStudentEmails(
				studentEmails,
				req.headers.authorization,
			),
		);
		if (studentEmails.some((email) => !registeredEmails.has(email))) {
			return res.status(422).json({
				error: 'One or more selected students are not registered',
			});
		}

		let questions;
		const hasSelectedQuestions = Array.isArray(session.questionIds);
		if (session.questionIds) {
			questions = await getQuestionsByIds(session.questionIds);
		} else {
			const randomResult = await getRandomQuestions(session.questionCount, session.topic);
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

		const snapshots = questionSnapshots(questions);
		const assigned = [];
		const alreadyAssigned = [];
		for (const studentEmail of studentEmails) {
			if (await quizAssignmentRepository.findByQuizAndStudent(quizId, studentEmail)) {
				alreadyAssigned.push(studentEmail);
				continue;
			}
			try {
				await quizAssignmentRepository.create({
					quizId,
					studentEmail,
					questions: snapshots,
					assignedByEmail: req.user.email,
					assignedByName: req.user.name || req.user.email,
				});
				assigned.push(studentEmail);
			} catch (error) {
				if (!isDuplicateKeyError(error)) {
					throw error;
				}
				alreadyAssigned.push(studentEmail);
			}
		}

		return res.status(assigned.length ? 201 : 200).json({
			quizId,
			assigned,
			alreadyAssigned,
		});
	} catch (error) {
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
		if (!session) {
			return res.status(404).json({ error: 'Quiz not found' });
		}
		if (!session.isActive) {
			return res.status(403).json({ error: 'Quiz is not active' });
		}

		const studentEmail = normalize(req.user.email);
		const existingAssignment =
			await quizAssignmentRepository.findByQuizAndStudent(quizId, studentEmail);
		if (existingAssignment) {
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

		let questions;
		if (session.questionIds) {
			const selectedQuestions = await getQuestionsByIds(session.questionIds);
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
			const randomResult = await getRandomQuestions(session.questionCount, session.topic);
			if (Object.prototype.hasOwnProperty.call(randomResult, 'available')) {
				return res.status(409).json({
					error: 'Not enough questions available right now',
				});
			}
			questions = randomResult.questions;
		}

		const assignedQuestions = questionSnapshots(questions);
		const assignment = quizAssignmentSchema.parse({
			quizId,
			studentEmail,
			questions: assignedQuestions,
			startedAt: new Date(),
		});

		try {
			await quizAssignmentRepository.create(assignment);
			return res.status(201).json(assignmentResponse(assignment));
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

			return res.status(200).json(assignmentResponse(concurrentAssignment));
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
		if (!session || (req.user.role !== 'admin' && session.createdBy !== req.user.email)) {
			return res.status(404).json({ error: 'Quiz not found' });
		}

		return res.status(200).json(session);
	} catch (error) {
		return sendRouteError(res, error, 'Failed to retrieve quiz');
	}
});

router.patch('/:quizId', ...quizManager, async (req, res) => {
	try {
		const quizId = normalize(req.params.quizId);
		const session = await quizSessionRepository.findByQuizId(quizId);
		if (!session) {
			return res.status(404).json({ error: 'Quiz not found' });
		}
		if (req.user.role !== 'admin' && session.createdBy !== req.user.email) {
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
				const selectedQuestions = await getQuestionsByIds(validatedUpdates.questionIds);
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
			const updatedSession = await quizSessionRepository.update(quizId, validatedUpdates);
			if (!updatedSession) {
				return res.status(404).json({ error: 'Quiz not found' });
			}
			if (snapshots) {
				const assignments = await quizAssignmentRepository.listByQuiz(quizId);
				for (const assignment of assignments) {
					await quizAssignmentRepository.updateQuestions(
						quizId,
						assignment.studentEmail,
						snapshots,
					);
				}
			}
			return res.status(200).json(updatedSession);
		}
		return res.status(200).json(session);
	} catch (error) {
		return sendRouteError(res, error, 'Failed to update quiz');
	}
});

router.delete('/:quizId', ...quizManager, async (req, res) => {
	try {
		const quizId = normalize(req.params.quizId);
		const session = await quizSessionRepository.findByQuizId(quizId);
		if (!session) {
			return res.status(404).json({ error: 'Quiz not found' });
		}
		if (req.user.role !== 'admin' && session.createdBy !== req.user.email) {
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
