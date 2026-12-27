const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const { GetParameterCommand, SSMClient } = require('@aws-sdk/client-ssm');
const { mockClient } = require('aws-sdk-client-mock');
const { after, before, beforeEach, describe, it } = require('node:test');

process.env.JWT_SECRET = 'quiz-service-test-secret';
process.env.INTERNAL_API_KEY = 'quiz-service-test-internal-key';

const quizAssignmentRepository = require('../src/repositories/quizAssignmentRepository');
const quizSessionRepository = require('../src/repositories/quizSessionRepository');
const answerKeyCrypto = require('../src/services/answerKeyCrypto');
const questionClient = require('../src/clients/questionClient');

const generatedAnswerKeys = [];
answerKeyCrypto.createEncryptedAnswerKey = async (input) => {
	generatedAnswerKeys.push(input);
	return `encrypted:${input.quizId}:v${input.version}`;
};

const app = require('../src/app');
const { request, startServer } = require('../http-helper');

const ssmMock = mockClient(SSMClient);
const sessions = [];
const assignments = [];
const answerKeys = [];
let bankQuestions = [];
let server;
let questionServer;
let identityServer;
let upstreamError = false;
let unregisteredStudentEmails = [];
let assignmentUpdatesBeforeFailure = null;
let afterAssignmentCreate = null;
const organizationGroupMembers = new Map();

function matchingQuestions(topic, organizationId) {
	return bankQuestions.filter(
		(question) =>
			(!topic || question.topic === topic) &&
			(organizationId
				? question.organizationId === organizationId
				: !question.organizationId),
	);
}

const questionApp = express();
questionApp.use(express.json());
questionApp.use((req, res, next) => {
	if (req.get('x-internal-key') !== process.env.INTERNAL_API_KEY) {
		return res.status(401).json({ error: 'Unauthorized' });
	}
	if (upstreamError) {
		return res.status(503).json({ error: 'Unavailable' });
	}
	return next();
});
questionApp.post('/questions/internal/selected', (req, res) => {
	const selected = (req.body.ids || [])
		.map((id) =>
			bankQuestions.find(
				(question) =>
					question._id === id &&
					(req.body.organizationId
						? question.organizationId === req.body.organizationId
						: !question.organizationId),
			),
		)
		.filter(Boolean)
		.map(({ _id, text, options, topic }) => ({ _id, text, options, topic }));
	return res.status(200).json({ questions: selected });
});
questionApp.post('/questions/internal/answers', (req, res) => {
	const selected = (req.body.ids || [])
		.map((id) =>
			bankQuestions.find(
				(question) =>
					question._id === id &&
					(req.body.organizationId
						? question.organizationId === req.body.organizationId
						: !question.organizationId),
			),
		)
		.filter(Boolean)
		.map(({ _id, correctIndex }) => ({ _id, correctIndex }));
	return res.status(200).json(selected);
});

const identityApp = express();
identityApp.use(express.json());
identityApp.post('/auth/students/verify', (req, res) => {
	if (!req.get('authorization')) {
		return res.status(401).json({ error: 'Unauthorized' });
	}
	return res.status(200).json({
		registeredEmails: req.body.studentEmails.filter(
			(email) => !unregisteredStudentEmails.includes(email),
		),
	});
});
identityApp.post('/auth/groups/internal/members', (req, res) => {
	if (req.get('x-internal-key') !== process.env.INTERNAL_API_KEY) {
		return res.status(401).json({ error: 'Unauthorized' });
	}
	const requestedGroups = req.body.groupIds.map((groupId) =>
		organizationGroupMembers.get(`${req.body.organizationId}:${groupId}`),
	);
	if (requestedGroups.some((members) => !members)) {
		return res.status(404).json({ error: 'Group not found' });
	}
	return res.status(200).json({
		studentEmails: [...new Set(requestedGroups.flat())],
	});
});
identityApp.post('/auth/teachers/resolve', (req, res) => {
	if (req.get('x-internal-key') !== process.env.INTERNAL_API_KEY) {
		return res.status(401).json({ error: 'Unauthorized' });
	}
	return res.status(200).json({
		teachers: req.body.emails.map((email) => ({
			email: email.toLowerCase(),
			name: 'Teacher',
		})),
	});
});

quizSessionRepository.findByQuizId = async (quizId) =>
	sessions.find((session) => session.quizId === quizId) || null;
quizSessionRepository.createWithAnswerKey = async (session, payload) => {
	if (sessions.some((item) => item.quizId === session.quizId)) {
		const error = new Error('Duplicate quiz ID');
		error.name = 'ConditionalCheckFailedException';
		throw error;
	}
	const created = {
		_id: '000000000000000000000001',
		__v: 0,
		isActive: true,
		questionSnapshotVersion: 0,
		questionSnapshotsSyncedVersion: 0,
		answerKeyVersion: 1,
		...session,
		createdAt: new Date().toISOString(),
		updatedAt: new Date().toISOString(),
	};
	sessions.push(created);
	answerKeys.push({
		quizId: created.quizId,
		version: 1,
		payload,
		status: 'pending',
	});
	return created;
};
quizSessionRepository.listAll = async () =>
	[...sessions].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
quizSessionRepository.listByCreator = async (createdBy) =>
	[...sessions]
		.filter((session) => session.createdBy === createdBy)
		.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
quizSessionRepository.listByOrganization = async (organizationId) =>
	sessions.filter((session) => session.organizationId === organizationId);
quizSessionRepository.updateWithAnswerKey = async (current, updates, payload) => {
	const session = sessions.find((item) => item.quizId === current.quizId);
	if (!session || session.__v !== current.__v) {
		return null;
	}
	const answerKeyVersion = (session.answerKeyVersion || 0) + 1;
	Object.assign(session, updates, {
		answerKeyVersion,
		updatedAt: new Date().toISOString(),
		__v: session.__v + 1,
	});
	answerKeys.push({
		quizId: session.quizId,
		version: answerKeyVersion,
		payload,
		status: 'pending',
	});
	return session;
};
quizSessionRepository.markQuestionSnapshotSynced = async (quizId, version) => {
	const session = sessions.find((item) => item.quizId === quizId);
	if (!session || session.questionSnapshotVersion !== version) {
		return null;
	}
	session.questionSnapshotsSyncedVersion = version;
	session.updatedAt = new Date().toISOString();
	session.__v += 1;
	return session;
};
quizAssignmentRepository.findByQuizAndStudent = async (quizId, studentEmail) =>
	assignments.find(
		(assignment) =>
			assignment.quizId === quizId && assignment.studentEmail === studentEmail,
	) || null;
quizAssignmentRepository.create = async (assignment) => {
	if (
		assignments.some(
			(item) =>
				item.quizId === assignment.quizId &&
				item.studentEmail === assignment.studentEmail,
		)
	) {
		const error = new Error('Duplicate assignment');
		error.name = 'ConditionalCheckFailedException';
		throw error;
	}
	const created = {
		_id: '000000000000000000000002',
		__v: 0,
		status: 'assigned',
		questionSnapshotVersion: 0,
		createdAt: new Date().toISOString(),
		updatedAt: new Date().toISOString(),
		...assignment,
	};
	if (assignment.startedAt instanceof Date) {
		created.startedAt = assignment.startedAt.toISOString();
	}
	assignments.push(created);
	if (afterAssignmentCreate) {
		const callback = afterAssignmentCreate;
		afterAssignmentCreate = null;
		await callback();
	}
	return created;
};
quizAssignmentRepository.listByQuiz = async (quizId) =>
	assignments.filter((assignment) => assignment.quizId === quizId);
quizAssignmentRepository.listByStudent = async (studentEmail) =>
	assignments.filter((assignment) => assignment.studentEmail === studentEmail);
quizAssignmentRepository.markStarted = async (quizId, studentEmail) => {
	const assignment = assignments.find(
		(item) => item.quizId === quizId && item.studentEmail === studentEmail,
	);
	if (!assignment) {
		return null;
	}
	assignment.startedAt ||= new Date().toISOString();
	return assignment;
};
quizAssignmentRepository.updateQuestions = async (
	quizId,
	studentEmail,
	questions,
	questionSnapshotVersion,
	answerKeyVersion,
) => {
	if (assignmentUpdatesBeforeFailure === 0) {
		assignmentUpdatesBeforeFailure = null;
		throw new Error('Simulated assignment update failure');
	}
	if (assignmentUpdatesBeforeFailure !== null) {
		assignmentUpdatesBeforeFailure -= 1;
	}
	const assignment = assignments.find(
		(item) => item.quizId === quizId && item.studentEmail === studentEmail,
	);
	if (!assignment) {
		return null;
	}
	if (assignment.questionSnapshotVersion >= questionSnapshotVersion) {
		return null;
	}
	assignment.questions = questions;
	assignment.questionSnapshotVersion = questionSnapshotVersion;
	assignment.answerKeyVersion = answerKeyVersion;
	assignment.updatedAt = new Date().toISOString();
	assignment.__v += 1;
	return assignment;
};
quizAssignmentRepository.complete = async (quizId, studentEmail) => {
	const assignment = assignments.find(
		(item) =>
			item.quizId === quizId &&
			item.studentEmail === studentEmail &&
			item.status === 'assigned',
	);
	if (!assignment) {
		return null;
	}
	Object.assign(assignment, {
		status: 'completed',
		completedAt: new Date().toISOString(),
		updatedAt: new Date().toISOString(),
		__v: assignment.__v + 1,
	});
	return assignment;
};
const teacherToken = jwt.sign(
	{ email: 'teacher@example.com', role: 'teacher' },
	process.env.JWT_SECRET,
);
const otherTeacherToken = jwt.sign(
	{ email: 'other@example.com', role: 'teacher' },
	process.env.JWT_SECRET,
);
const adminToken = jwt.sign(
	{ email: 'admin@example.com', role: 'admin' },
	process.env.JWT_SECRET,
);
const studentToken = jwt.sign(
	{ email: 'student@example.com', role: 'student' },
	process.env.JWT_SECRET,
);
const orgOneTeacherToken = jwt.sign(
	{ email: 'teacher@nims.com', role: 'teacher', organizationId: 'nims' },
	process.env.JWT_SECRET,
);
const orgOneAdminToken = jwt.sign(
	{ email: 'admin@nims.com', role: 'org_admin', organizationId: 'nims' },
	process.env.JWT_SECRET,
);
const orgTwoAdminToken = jwt.sign(
	{ email: 'admin@ghrce.org', role: 'org_admin', organizationId: 'ghrce' },
	process.env.JWT_SECRET,
);
const orgTwoStudentToken = jwt.sign(
	{ email: 'student@example.com', role: 'student', organizationId: 'ghrce' },
	process.env.JWT_SECRET,
);

describe('quiz-service HTTP routes', () => {
	before(async () => {
		questionServer = await startServer(questionApp);
		identityServer = await startServer(identityApp);
		process.env.QUESTION_SERVICE_URL = questionServer.baseUrl;
		process.env.IDENTITY_SERVICE_URL = identityServer.baseUrl;
		server = await startServer(app);
	});

	after(async () => {
		await server.close();
		await questionServer.close();
		await identityServer.close();
	});

	beforeEach(() => {
		sessions.length = 0;
		assignments.length = 0;
		answerKeys.length = 0;
		generatedAnswerKeys.length = 0;
		upstreamError = false;
		assignmentUpdatesBeforeFailure = null;
		afterAssignmentCreate = null;
		unregisteredStudentEmails = [];
		organizationGroupMembers.clear();
		bankQuestions = Array.from({ length: 10 }, (_, index) => ({
			_id: String(index + 1).padStart(24, '0'),
			text: `Question ${index + 1}`,
			options: ['A', 'B'],
			correctIndex: index % 2,
			topic: 'math',
			createdBy: 'teacher@example.com',
		}));
		process.env.QUESTION_SERVICE_URL = questionServer.baseUrl;
		process.env.IDENTITY_SERVICE_URL = identityServer.baseUrl;
	});

	it('creates quiz sessions with selected questions and queues a versioned answer key', async () => {
		assert.deepEqual(await request(server.baseUrl, '/health'), {
			status: 200,
			body: { status: 'quiz-service ok' },
		});
		assert.deepEqual(await request(server.baseUrl, '/health/quiz'), {
			status: 200,
			body: { status: 'quiz-service ok' },
		});

		const missingQuestionSet = await request(server.baseUrl, '/quiz', {
			method: 'POST',
			token: teacherToken,
			body: { quizId: 'empty-quiz', questionCount: 1 },
		});
		assert.equal(missingQuestionSet.status, 400);

		assert.equal((await request(server.baseUrl, '/quiz', {
			method: 'POST',
			body: { quizId: 'math-quiz', questionCount: 2 },
		})).status, 401);
		assert.equal((await request(server.baseUrl, '/quiz', {
			method: 'POST',
			token: studentToken,
			body: { quizId: 'math-quiz', questionCount: 2 },
		})).status, 403);
		const firstLoginToken = jwt.sign(
			{
				email: 'teacher@example.com',
				role: 'teacher',
				mustChangePassword: true,
			},
			process.env.JWT_SECRET,
		);
		assert.deepEqual(await request(server.baseUrl, '/quiz', {
			method: 'POST',
			token: firstLoginToken,
			body: { quizId: 'math-quiz', questionCount: 2 },
		}), {
			status: 403,
			body: { error: 'Password change required' },
		});

		const unavailable = await request(server.baseUrl, '/quiz', {
			method: 'POST',
			token: teacherToken,
			body: {
				quizId: 'math-quiz',
				questionCount: 2,
				questionIds: ['1'.padStart(24, '0'), 'f'.repeat(24)],
			},
		});
		assert.equal(unavailable.status, 422, JSON.stringify(unavailable.body));

		const invalid = await request(server.baseUrl, '/quiz', {
			method: 'POST',
			token: teacherToken,
			body: {
				quizId: 'internal',
				questionCount: 2,
				questionIds: ['1'.padStart(24, '0'), '2'.padStart(24, '0')],
			},
		});
		assert.equal(invalid.status, 400);

		bankQuestions = Array.from({ length: 10 }, (_, index) => ({
			_id: String(index + 1).padStart(24, '0'),
			text: `Question ${index + 1}`,
			options: ['A', 'B'],
			correctIndex: index % 2,
			topic: 'math',
			createdBy: 'teacher@example.com',
		}));
		const created = await request(server.baseUrl, '/quiz', {
			method: 'POST',
			token: teacherToken,
			body: {
				quizId: ' Math-Quiz ',
				questionCount: 2,
				topic: ' Math ',
				questionIds: ['1'.padStart(24, '0'), '2'.padStart(24, '0')],
				createdBy: 'attacker@example.com',
				revealScore: true,
			},
		});
		assert.equal(created.status, 201);
		assert.equal(created.body.quizId, 'math-quiz');
		assert.equal(created.body.topic, 'math');
		assert.equal(created.body.createdBy, 'teacher@example.com');
		assert.equal(created.body.revealScore, true);
		assert.equal(created.body.answerKeyVersion, 1);
		assert.equal(answerKeys.length, 1);
		assert.equal(answerKeys[0].status, 'pending');
		assert.equal(answerKeys[0].payload, 'encrypted:math-quiz:v1');
		assert.deepEqual(generatedAnswerKeys[0].answers, [
			{ _id: '1'.padStart(24, '0'), correctIndex: 0 },
			{ _id: '2'.padStart(24, '0'), correctIndex: 1 },
		]);

		const duplicate = await request(server.baseUrl, '/quiz', {
			method: 'POST',
			token: teacherToken,
			body: {
				quizId: 'math-quiz',
				questionCount: 1,
				questionIds: ['1'.padStart(24, '0')],
			},
		});
		assert.equal(duplicate.status, 409);

		upstreamError = true;
		const upstream = await request(server.baseUrl, '/quiz', {
			method: 'POST',
			token: teacherToken,
			body: {
				quizId: 'other-quiz',
				questionCount: 1,
				questionIds: ['1'.padStart(24, '0')],
			},
		});
		assert.equal(upstream.status, 502);
		assert.deepEqual(upstream.body, { error: 'Question service unavailable' });
		upstreamError = false;
	});

	it('keeps quizzes, questions, and assignments inside their organization', async () => {
		bankQuestions = [{
			_id: 'a'.repeat(24),
			text: 'NIMS question',
			options: ['A', 'B'],
			correctIndex: 0,
			topic: 'math',
			organizationId: 'nims',
		}];
		const created = await request(server.baseUrl, '/quiz', {
			method: 'POST',
			token: orgOneTeacherToken,
			body: {
				quizId: 'nims-quiz',
				questionCount: 1,
				questionIds: ['a'.repeat(24)],
			},
		});
		assert.equal(created.status, 201);
		assert.equal(created.body.organizationId, 'nims');

		assert.deepEqual((await request(server.baseUrl, '/quiz', {
			token: orgTwoAdminToken,
		})).body, []);
		assert.deepEqual((await request(server.baseUrl, '/quiz', {
			token: orgOneAdminToken,
		})).body.map((session) => session.quizId), ['nims-quiz']);
		assert.equal((await request(server.baseUrl, '/quiz/nims-quiz/start', {
			method: 'POST',
			token: orgTwoStudentToken,
		})).status, 404);

		assignments.push({
			quizId: 'nims-quiz',
			studentEmail: 'student@example.com',
			organizationId: 'nims',
			questions: [{ questionId: 'nims-question', text: 'NIMS question', options: ['A', 'B'] }],
			status: 'assigned',
			assignedByName: 'NIMS Teacher',
		});
		assert.deepEqual((await request(server.baseUrl, '/quiz/assignments/mine', {
			token: orgTwoStudentToken,
		})).body, []);
		assert.equal((await request(
			server.baseUrl,
			'/quiz/internal/assignment?quizId=nims-quiz&studentEmail=student%40example.com',
			{ internalKey: process.env.INTERNAL_API_KEY },
		)).status, 404);
		assert.equal((await request(
			server.baseUrl,
			'/quiz/internal/assignment?quizId=nims-quiz&studentEmail=student%40example.com&organizationId=nims',
			{ internalKey: process.env.INTERNAL_API_KEY },
		)).status, 200);
	});

	it('validates, stores, and assigns the teacher-selected questions', async () => {
		const selectedId = 'a'.repeat(24);
		bankQuestions = [
			{
				_id: selectedId,
				text: 'Selected math question',
				options: ['A', 'B'],
				correctIndex: 1,
				topic: 'math',
			},
			{
				_id: 'b'.repeat(24),
				text: 'Science question',
				options: ['X', 'Y'],
				correctIndex: 0,
				topic: 'science',
			},
		];

		const created = await request(server.baseUrl, '/quiz', {
			method: 'POST',
			token: teacherToken,
			body: {
				quizId: 'picked-quiz',
				questionCount: 1,
				topic: 'math',
				questionIds: [selectedId],
			},
		});

		assert.equal(created.status, 201);
		assert.deepEqual(created.body.questionIds, [selectedId]);

		const countMismatch = await request(server.baseUrl, '/quiz', {
			method: 'POST',
			token: teacherToken,
			body: {
				quizId: 'count-mismatch-quiz',
				questionCount: 2,
				topic: 'math',
				questionIds: [selectedId],
			},
		});
		assert.equal(countMismatch.status, 400);

		const duplicateIds = await request(server.baseUrl, '/quiz', {
			method: 'POST',
			token: teacherToken,
			body: {
				quizId: 'duplicate-question-quiz',
				questionCount: 2,
				topic: 'math',
				questionIds: [selectedId, selectedId],
			},
		});
		assert.equal(duplicateIds.status, 400);

		const mismatch = await request(server.baseUrl, '/quiz', {
			method: 'POST',
			token: teacherToken,
			body: {
				quizId: 'wrong-topic-quiz',
				questionCount: 1,
				topic: 'math',
				questionIds: ['b'.repeat(24)],
			},
		});
		assert.equal(mismatch.status, 422);

		const missing = await request(server.baseUrl, '/quiz', {
			method: 'POST',
			token: teacherToken,
			body: {
				quizId: 'missing-question-quiz',
				questionCount: 1,
				topic: 'math',
				questionIds: ['c'.repeat(24)],
			},
		});
		assert.equal(missing.status, 422);

		const started = await request(server.baseUrl, '/quiz/picked-quiz/start', {
			method: 'POST',
			token: studentToken,
		});
		assert.equal(started.status, 201);
		assert.deepEqual(started.body.questions, [{
			questionId: selectedId,
			text: 'Selected math question',
			options: ['A', 'B'],
		}]);
		assert.ok(started.body.questions.every((question) => !('correctIndex' in question)));
	});

	it('lets only the quiz owner assign it and lists each assignment for its student', async () => {
		const selectedId = 'a'.repeat(24);
		bankQuestions = [{
			_id: selectedId,
			text: 'Selected math question',
			options: ['A', 'B'],
			correctIndex: 1,
			topic: 'math',
		}];
		await request(server.baseUrl, '/quiz', {
			method: 'POST',
			token: teacherToken,
			body: {
				quizId: 'roster-quiz',
				questionCount: 1,
				topic: 'math',
				questionIds: [selectedId],
			},
		});

		assert.equal((await request(server.baseUrl, '/quiz/roster-quiz/assign', {
			method: 'POST',
			token: otherTeacherToken,
			body: { studentEmails: ['student@example.com'] },
		})).status, 404);
		unregisteredStudentEmails = ['unknown@example.com'];
		const unregistered = await request(server.baseUrl, '/quiz/roster-quiz/assign', {
			method: 'POST',
			token: teacherToken,
			body: { studentEmails: ['unknown@example.com'] },
		});
		assert.equal(unregistered.status, 422);
		assert.deepEqual(unregistered.body, {
			error: 'One or more selected students are not registered',
		});
		assert.equal(assignments.length, 0);
		unregisteredStudentEmails = [];

		const assigned = await request(server.baseUrl, '/quiz/roster-quiz/assign', {
			method: 'POST',
			token: teacherToken,
			body: { studentEmails: ['STUDENT@example.com'] },
		});
		assert.equal(assigned.status, 201);
		assert.deepEqual(assigned.body, {
			quizId: 'roster-quiz',
			assigned: ['student@example.com'],
			alreadyAssigned: [],
		});

		const studentAssignments = await request(server.baseUrl, '/quiz/assignments/mine', {
			token: studentToken,
		});
		assert.equal(studentAssignments.status, 200);
		assert.deepEqual(studentAssignments.body, [{
			quizId: 'roster-quiz',
			questionCount: 1,
			status: 'assigned',
			createdAt: assignments[0].createdAt,
			assignedByName: 'Teacher',
			assignedByEmail: 'teacher@example.com',
		}]);
		assert.equal((await request(server.baseUrl, '/quiz/assignments/mine', {
			token: teacherToken,
		})).status, 403);

		const repeated = await request(server.baseUrl, '/quiz/roster-quiz/assign', {
			method: 'POST',
			token: teacherToken,
			body: { studentEmails: ['student@example.com'] },
		});
		assert.equal(repeated.status, 200);
		assert.deepEqual(repeated.body.alreadyAssigned, ['student@example.com']);

		const started = await request(server.baseUrl, '/quiz/roster-quiz/start', {
			method: 'POST',
			token: studentToken,
		});
		assert.equal(started.status, 200);
		assert.deepEqual(started.body.questions, [{
			questionId: selectedId,
			text: 'Selected math question',
			options: ['A', 'B'],
		}]);
		assert.ok(assignments[0].startedAt);
	});

	it('assigns a quiz once to the members of selected organization groups', async () => {
		const selectedId = 'd'.repeat(24);
		bankQuestions = [{
			_id: selectedId,
			text: 'Organization math question',
			options: ['A', 'B'],
			correctIndex: 1,
			topic: 'math',
			organizationId: 'nims',
		}];
		const created = await request(server.baseUrl, '/quiz', {
			method: 'POST',
			token: orgOneTeacherToken,
			body: {
				quizId: 'group-assignment-quiz',
				questionCount: 1,
				topic: 'math',
				questionIds: [selectedId],
			},
		});
		assert.equal(created.status, 201);
		organizationGroupMembers.set('nims:class-8a', [
			'student@nims.com',
			'another.student@nims.com',
		]);

		const assigned = await request(
			server.baseUrl,
			'/quiz/group-assignment-quiz/assign',
			{
				method: 'POST',
				token: orgOneTeacherToken,
				body: {
					groupIds: ['class-8a'],
					studentEmails: ['student@nims.com'],
				},
			},
		);
		assert.equal(assigned.status, 201);
		assert.deepEqual(assigned.body.assigned.sort(), [
			'another.student@nims.com',
			'student@nims.com',
		]);
		assert.equal(assignments.length, 2);

		organizationGroupMembers.set('nims:class-8a', [
			'student@nims.com',
			'another.student@nims.com',
			'new.student@nims.com',
		]);
		const nextAssignment = await request(
			server.baseUrl,
			'/quiz/group-assignment-quiz/assign',
			{
				method: 'POST',
				token: orgOneTeacherToken,
				body: { groupIds: ['class-8a'] },
			},
		);
		assert.equal(nextAssignment.status, 201);
		assert.deepEqual(nextAssignment.body.assigned, ['new.student@nims.com']);
		assert.deepEqual(
			nextAssignment.body.alreadyAssigned.sort(),
			['another.student@nims.com', 'student@nims.com'],
		);

		const missingGroup = await request(
			server.baseUrl,
			'/quiz/group-assignment-quiz/assign',
			{
				method: 'POST',
				token: orgOneTeacherToken,
				body: { groupIds: ['not-in-nims'] },
			},
		);
		assert.equal(missingGroup.status, 404);
	});

	it('updates the stored snapshots of existing assignments when questions are edited', async () => {
		const firstId = 'a'.repeat(24);
		const nextId = 'b'.repeat(24);
		bankQuestions = [
			{ _id: firstId, text: 'First question', options: ['A', 'B'], correctIndex: 0, topic: 'math' },
			{ _id: nextId, text: 'Replacement question', options: ['C', 'D'], correctIndex: 1, topic: 'math' },
		];
		await request(server.baseUrl, '/quiz', {
			method: 'POST',
			token: teacherToken,
			body: {
				quizId: 'editable-quiz',
				questionCount: 1,
				topic: 'math',
				questionIds: [firstId],
			},
		});
		await request(server.baseUrl, '/quiz/editable-quiz/assign', {
			method: 'POST',
			token: teacherToken,
			body: { studentEmails: ['student@example.com'] },
		});
		assignments[0].status = 'completed';

		const update = await request(server.baseUrl, '/quiz/editable-quiz', {
			method: 'PATCH',
			token: teacherToken,
			body: { questionIds: [nextId] },
		});
		assert.equal(update.status, 200);
		assert.deepEqual(update.body.questionIds, [nextId]);
		assert.equal(update.body.answerKeyVersion, 2);
		assert.equal(answerKeys.length, 2);
		assert.equal(answerKeys[1].payload, 'encrypted:editable-quiz:v2');
		assert.equal('questionSnapshotVersion' in update.body, false);
		assert.equal(assignments[0].status, 'completed');
		assert.equal(assignments[0].questionSnapshotVersion, 1);
		assert.equal(assignments[0].answerKeyVersion, 2);
		assert.equal(sessions[0].questionSnapshotsSyncedVersion, 1);
		assert.deepEqual(assignments[0].questions, [{
			questionId: nextId,
			text: 'Replacement question',
			options: ['C', 'D'],
		}]);
	});

	it('recovers partial snapshot synchronization and repairs stale assignments before start', async () => {
		const firstId = 'c'.repeat(24);
		const nextId = 'd'.repeat(24);
		bankQuestions = [
			{ _id: firstId, text: 'First question', options: ['A', 'B'], correctIndex: 0, topic: 'math' },
			{ _id: nextId, text: 'Replacement question', options: ['C', 'D'], correctIndex: 1, topic: 'math' },
		];
		await request(server.baseUrl, '/quiz', {
			method: 'POST',
			token: teacherToken,
			body: {
				quizId: 'recoverable-quiz',
				questionCount: 1,
				topic: 'math',
				questionIds: [firstId],
			},
		});
		await request(server.baseUrl, '/quiz/recoverable-quiz/assign', {
			method: 'POST',
			token: teacherToken,
			body: { studentEmails: ['other@example.com', 'student@example.com'] },
		});

		assignmentUpdatesBeforeFailure = 1;
		const failedUpdate = await request(server.baseUrl, '/quiz/recoverable-quiz', {
			method: 'PATCH',
			token: teacherToken,
			body: { questionIds: [nextId] },
		});
		assert.equal(failedUpdate.status, 500);
		assert.equal(sessions[0].questionSnapshotVersion, 1);
		assert.equal(sessions[0].questionSnapshotsSyncedVersion, 0);
		assert.deepEqual(
			assignments.map((assignment) => assignment.questionSnapshotVersion),
			[1, 0],
		);

		const started = await request(server.baseUrl, '/quiz/recoverable-quiz/start', {
			method: 'POST',
			token: studentToken,
		});
		assert.equal(started.status, 200);
		assert.equal(started.body.questions[0].questionId, nextId);
		assert.equal(assignments[1].questionSnapshotVersion, 1);

		const retryUpdate = await request(server.baseUrl, '/quiz/recoverable-quiz', {
			method: 'PATCH',
			token: teacherToken,
			body: {},
		});
		assert.equal(retryUpdate.status, 200);
		assert.equal(sessions[0].questionSnapshotsSyncedVersion, 1);

		assert.ok(assignments.every((assignment) => assignment.questionSnapshotVersion === 1));
	});

	it('reconciles an assignment created concurrently with a question snapshot edit', async () => {
		const firstId = 'e'.repeat(24);
		const nextId = 'f'.repeat(24);
		bankQuestions = [
			{ _id: firstId, text: 'First question', options: ['A', 'B'], correctIndex: 0, topic: 'math' },
			{ _id: nextId, text: 'Replacement question', options: ['C', 'D'], correctIndex: 1, topic: 'math' },
		];
		await request(server.baseUrl, '/quiz', {
			method: 'POST',
			token: teacherToken,
			body: {
				quizId: 'concurrent-quiz',
				questionCount: 1,
				topic: 'math',
				questionIds: [firstId],
			},
		});
		afterAssignmentCreate = async () => {
			const session = sessions.find((item) => item.quizId === 'concurrent-quiz');
			session.questionIds = [nextId];
			session.questionSnapshotVersion = 1;
			session.questionSnapshots = [{
				questionId: nextId,
				text: 'Replacement question',
				options: ['C', 'D'],
			}];
			session.__v += 1;
		};

		const assigned = await request(server.baseUrl, '/quiz/concurrent-quiz/assign', {
			method: 'POST',
			token: teacherToken,
			body: { studentEmails: ['student@example.com'] },
		});
		assert.equal(assigned.status, 201);
		assert.equal(assignments[0].questionSnapshotVersion, 1);
		assert.equal(assignments[0].questions[0].questionId, nextId);
	});

	it('loads and caches the question service URL from SSM when no local override is set', async () => {
		const previousUrl = process.env.QUESTION_SERVICE_URL;
		const previousParameter = process.env.QUESTION_SERVICE_URL_PARAMETER;
		delete process.env.QUESTION_SERVICE_URL;
		process.env.QUESTION_SERVICE_URL_PARAMETER = '/test/services/question/url';
		ssmMock.reset();
		ssmMock.on(GetParameterCommand, { Name: process.env.QUESTION_SERVICE_URL_PARAMETER }).resolves({
			Parameter: { Value: questionServer.baseUrl },
		});

		try {
			const questionId = '1'.padStart(24, '0');
			const expected = [{ _id: questionId, correctIndex: 0 }];
			assert.deepEqual(await questionClient.getAnswersByIds([questionId]), expected);
			assert.deepEqual(await questionClient.getAnswersByIds([questionId]), expected);
			assert.equal(ssmMock.commandCalls(GetParameterCommand).length, 1);
		} finally {
			process.env.QUESTION_SERVICE_URL = previousUrl;
			process.env.QUESTION_SERVICE_URL_PARAMETER = previousParameter;
			ssmMock.reset();
		}
	});

	it('enforces teacher ownership when updating quiz settings', async () => {
		const createQuiz = (quizId, token = teacherToken) =>
			request(server.baseUrl, '/quiz', {
				method: 'POST',
				token,
				body: {
					quizId,
					questionCount: 1,
					questionIds: ['1'.padStart(24, '0')],
				},
			});
		await createQuiz('owned-quiz');
		assert.equal((await request(server.baseUrl, '/quiz', { token: otherTeacherToken })).body.length, 0);
		assert.equal((await request(server.baseUrl, '/quiz', { token: adminToken })).body.length, 1);

		const forbiddenPatch = await request(server.baseUrl, '/quiz/owned-quiz', {
			method: 'PATCH',
			token: otherTeacherToken,
			body: { isActive: false },
		});
		assert.equal(forbiddenPatch.status, 403);
		const update = await request(server.baseUrl, '/quiz/owned-quiz', {
			method: 'PATCH',
			token: teacherToken,
			body: { isActive: false, questionCount: 90 },
		});
		assert.equal(update.status, 200);
		assert.equal(update.body.isActive, false);
		assert.equal(update.body.questionCount, 1);
	});

	it('starts once, returns the same snapshot on refresh, and handles unavailable quizzes', async () => {
		await request(server.baseUrl, '/quiz', {
			method: 'POST',
			token: teacherToken,
			body: {
				quizId: 'start-quiz',
				questionCount: 2,
				questionIds: ['1'.padStart(24, '0'), '2'.padStart(24, '0')],
				revealScore: true,
			},
		});

		const started = await request(server.baseUrl, '/quiz/START-QUIZ/start', {
			method: 'POST',
			token: studentToken,
		});
		assert.equal(started.status, 201);
		assert.equal(started.body.questions.length, 2);
		assert.ok(started.body.questions.every((question) => !('correctIndex' in question)));

		bankQuestions = [{
			_id: 'd'.repeat(24),
			text: 'Different',
			options: ['X', 'Y'],
			correctIndex: 0,
			topic: 'math',
			createdBy: 'teacher@example.com',
		}];
		const refreshed = await request(server.baseUrl, '/quiz/start-quiz/start', {
			method: 'POST',
			token: studentToken,
		});
		assert.equal(refreshed.status, 200);
		assert.deepEqual(refreshed.body.questions, started.body.questions);

		const internal = await request(server.baseUrl, '/quiz/internal/assignment?quizId=START-QUIZ&studentEmail=STUDENT%40EXAMPLE.COM', {
			internalKey: process.env.INTERNAL_API_KEY,
		});
		assert.equal(internal.status, 200);
		assert.deepEqual(internal.body.questionIds, started.body.questions.map((question) => question.questionId));
		assert.equal(internal.body.revealScore, true);
		assert.equal(internal.body.assignedByName, 'Teacher');
		assert.equal(internal.body.assignedByEmail, 'teacher@example.com');
		assert.equal((await request(server.baseUrl, '/quiz/internal/session?quizId=start-quiz', {
			internalKey: process.env.INTERNAL_API_KEY,
		})).body.createdBy, 'teacher@example.com');
		assert.equal((await request(server.baseUrl, '/quiz/internal/session?quizId=start-quiz')).status, 401);

		const complete = await request(server.baseUrl, '/quiz/internal/assignment/complete', {
			method: 'POST',
			internalKey: process.env.INTERNAL_API_KEY,
			body: { quizId: 'start-quiz', studentEmail: 'student@example.com' },
		});
		assert.equal(complete.status, 200);
		assert.equal((await request(server.baseUrl, '/quiz/start-quiz/start', {
			method: 'POST',
			token: studentToken,
		})).status, 409);

		assert.equal((await request(server.baseUrl, '/quiz/missing-quiz/start', {
			method: 'POST',
			token: studentToken,
		})).status, 404);
		await request(server.baseUrl, '/quiz', {
			method: 'POST',
			token: teacherToken,
			body: {
				quizId: 'inactive-quiz',
				questionCount: 1,
				questionIds: ['d'.repeat(24)],
			},
		});
		await request(server.baseUrl, '/quiz/inactive-quiz', {
			method: 'PATCH',
			token: teacherToken,
			body: { isActive: false },
		});
		assert.equal((await request(server.baseUrl, '/quiz/inactive-quiz/start', {
			method: 'POST',
			token: studentToken,
		})).status, 403);

		const unauthorized = await request(server.baseUrl, '/quiz/internal/assignment?quizId=start-quiz&studentEmail=student%40example.com');
		assert.equal(unauthorized.status, 401);
	});

	it('does not expose unused quiz detail, delete, or snapshot-reconcile routes', async () => {
		for (const [path, method] of [
			['/quiz/unused-quiz', 'GET'],
			['/quiz/unused-quiz', 'DELETE'],
			['/quiz/unused-quiz/snapshots/reconcile', 'POST'],
		]) {
			const response = await fetch(`${server.baseUrl}${path}`, { method });
			assert.equal(response.status, 404);
		}
	});

	it('returns conflicts when the question bank shrinks', async () => {
		await request(server.baseUrl, '/quiz', {
			method: 'POST',
			token: teacherToken,
			body: {
				quizId: 'shrunk-quiz',
				questionCount: 2,
				questionIds: ['1'.padStart(24, '0'), '2'.padStart(24, '0')],
			},
		});
		bankQuestions = bankQuestions.slice(0, 1);
		const unavailable = await request(server.baseUrl, '/quiz/shrunk-quiz/start', {
			method: 'POST',
			token: studentToken,
		});
		assert.equal(unavailable.status, 409);
	});
});
