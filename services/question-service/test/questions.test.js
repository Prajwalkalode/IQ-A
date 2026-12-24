const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { after, before, beforeEach, describe, it } = require('node:test');

process.env.JWT_SECRET = 'question-service-test-secret';
process.env.INTERNAL_API_KEY = 'question-service-test-internal-key';

const questionRepository = require('../src/repositories/questionRepository');
const app = require('../src/app');
const { request, startServer } = require('../http-helper');

const questions = [];
let server;
let failCount = false;
let createManyCalls = 0;
let nextId = 1;

function matchesTopic(question, topic) {
	return !topic || question.topic === topic;
}

function matchesOrganization(question, organizationId) {
	if (organizationId === undefined) return true;
	if (organizationId === null) return !question.organizationId;
	return question.organizationId === organizationId;
}

questionRepository.create = async (data) => {
	const id = String(nextId++).padStart(24, '0');
	const now = new Date().toISOString();
	const question = {
		_id: id,
		__v: 0,
		...data,
		createdAt: now,
		updatedAt: now,
	};
	questions.push(question);
	return question;
};
questionRepository.createMany = async (data) => {
	createManyCalls += 1;
	return Promise.all(data.map((question) => questionRepository.create(question)));
};

questionRepository.countByTopic = async (topic, organizationId) => {
	if (failCount) {
		throw new Error('Database unavailable');
	}
	return questions.filter(
		(question) =>
			matchesTopic(question, topic) &&
			matchesOrganization(question, organizationId),
	).length;
};
questionRepository.findRandomByTopic = async (topic, count, organizationId) => {
	const availableQuestions = questions.filter(
		(question) =>
			matchesTopic(question, topic) &&
			matchesOrganization(question, organizationId),
	);
	return {
		available: availableQuestions.length,
		questions: availableQuestions.slice(0, count).map(({ _id, text, options }) => ({
			_id,
			text,
			options,
		})),
	};
};
questionRepository.findAnswersByIds = async (ids, organizationId) => {
	const idSet = new Set(ids.map((id) => id.toLowerCase()));
	return questions
		.filter(
			(question) =>
				idSet.has(question._id.toLowerCase()) &&
				matchesOrganization(question, organizationId),
		)
		.map(({ _id, correctIndex }) => ({ _id, correctIndex }));
};
questionRepository.list = async ({
	topic,
	search,
	tags = [],
	tagMatch = 'any',
	page,
	limit,
	organizationId,
}) => {
	const searchTerm = search?.toLowerCase();
	const filtered = questions
		.filter((question) => {
			const matchesSearch =
				!searchTerm || question.text.toLowerCase().includes(searchTerm);
			const questionTags = question.tags || [];
			const matchesTags = !tags.length || (
				tagMatch === 'all'
					? tags.every((tag) => questionTags.includes(tag))
					: tags.some((tag) => questionTags.includes(tag))
			);
			return (
				matchesTopic(question, topic) &&
				matchesOrganization(question, organizationId) &&
				matchesSearch &&
				matchesTags
			);
		})
		.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
	return {
		questions: filtered.slice((page - 1) * limit, page * limit),
		total: filtered.length,
	};
};
questionRepository.listTags = async (organizationId, topic) =>
	[...new Set(
		questions
			.filter((question) =>
				matchesOrganization(question, organizationId) &&
				matchesTopic(question, topic),
			)
			.flatMap((question) => question.tags || []),
	)].sort();
questionRepository.listTopics = async (organizationId) =>
	[...new Set(
		questions
			.filter((question) => matchesOrganization(question, organizationId))
			.map((question) => question.topic)
			.filter(Boolean),
	)].sort();
questionRepository.findById = async (id, organizationId) => {
	const question = questions.find((item) => item._id === id.toLowerCase());
	return question && matchesOrganization(question, organizationId)
		? question
		: null;
};
questionRepository.findByIds = async (ids, organizationId) =>
	Promise.all(ids.map((id) => questionRepository.findById(id, organizationId)));
questionRepository.update = async (id, updates, organizationId) => {
	const existingQuestion = await questionRepository.findById(id, organizationId);
	if (!existingQuestion) {
		return null;
	}
	const question = {
		...existingQuestion,
		...updates,
		updatedAt: new Date().toISOString(),
		__v: (existingQuestion.__v || 0) + 1,
	};
	const index = questions.findIndex((item) => item._id === id.toLowerCase());
	questions[index] = question;
	return question;
};
questionRepository.updateTags = async (id, tags, organizationId, expectedVersion) => {
	const question = await questionRepository.findById(id, organizationId);
	if (!question || question.__v !== expectedVersion) {
		return null;
	}
	Object.assign(question, {
		tags,
		updatedAt: new Date().toISOString(),
		__v: (question.__v || 0) + 1,
	});
	return question;
};
questionRepository.deleteById = async (id, organizationId) => {
	const index = questions.findIndex(
		(question) =>
			question._id === id.toLowerCase() &&
			matchesOrganization(question, organizationId),
	);
	if (index < 0) {
		return null;
	}
	return questions.splice(index, 1)[0];
};

const teacherToken = jwt.sign(
	{ email: 'teacher@example.com', name: 'Question Teacher', role: 'teacher' },
	process.env.JWT_SECRET,
);
const studentToken = jwt.sign(
	{ email: 'student@example.com', role: 'student' },
	process.env.JWT_SECRET,
);
const adminToken = jwt.sign(
	{ email: 'admin@example.com', role: 'admin' },
	process.env.JWT_SECRET,
);
const orgManagerToken = jwt.sign(
	{ email: 'manager@example.com', role: 'org_manager' },
	process.env.JWT_SECRET,
);
const orgOneTeacherToken = jwt.sign(
	{ email: 'teacher@nims.com', name: 'NIMS Teacher', role: 'teacher', organizationId: 'nims' },
	process.env.JWT_SECRET,
);
const orgTwoTeacherToken = jwt.sign(
	{ email: 'teacher@ghrce.org', role: 'teacher', organizationId: 'ghrce' },
	process.env.JWT_SECRET,
);
const orgOneOtherTeacherToken = jwt.sign(
	{ email: 'colleague@nims.com', role: 'teacher', organizationId: 'nims' },
	process.env.JWT_SECRET,
);
const orgOneAdminToken = jwt.sign(
	{ email: 'admin@nims.com', role: 'org_admin', organizationId: 'nims' },
	process.env.JWT_SECRET,
);

describe('question-service HTTP routes', () => {
	before(async () => {
		server = await startServer(app);
	});

	after(async () => {
		await server.close();
	});

	beforeEach(() => {
		questions.length = 0;
		nextId = 1;
		failCount = false;
		createManyCalls = 0;
	});

	it('creates, filters, updates, and deletes questions with owner from token', async () => {
		assert.deepEqual(await request(server.baseUrl, '/health'), {
			status: 200,
			body: { status: 'question-service ok' },
		});
		assert.deepEqual(await request(server.baseUrl, '/health/question'), {
			status: 200,
			body: { status: 'question-service ok' },
		});
		assert.equal((await request(server.baseUrl, '/questions', {
			method: 'POST',
			body: { text: 'Question', options: ['A', 'B'], correctIndex: 0 },
		})).status, 401);
		assert.equal((await request(server.baseUrl, '/questions', {
			method: 'GET',
			token: studentToken,
		})).status, 403);
		assert.equal((await request(server.baseUrl, '/questions', {
			method: 'GET',
			token: orgManagerToken,
		})).status, 403);
		const firstLoginToken = jwt.sign(
			{ email: 'teacher@example.com', role: 'teacher', mustChangePassword: true },
			process.env.JWT_SECRET,
		);
		assert.deepEqual(await request(server.baseUrl, '/questions', {
			method: 'POST',
			token: firstLoginToken,
			body: { text: 'Question', options: ['A', 'B'], correctIndex: 0 },
		}), {
			status: 403,
			body: { error: 'Password change required' },
		});

		const invalid = await request(server.baseUrl, '/questions', {
			method: 'POST',
			token: teacherToken,
			body: { text: 'Invalid', options: ['Only one'], correctIndex: 2 },
		});
		assert.equal(invalid.status, 400);

		const created = await request(server.baseUrl, '/questions', {
			method: 'POST',
			token: teacherToken,
			body: {
				text: '  Capital of France? ',
				options: [' Paris ', 'London'],
				correctIndex: 0,
				topic: ' Geography ',
				createdBy: 'attacker@example.com',
				createdByName: 'Attacker',
			},
		});
		assert.equal(created.status, 201);
		assert.equal(created.body.text, 'Capital of France?');
		assert.equal(created.body.options[0], 'Paris');
		assert.equal(created.body.topic, 'geography');
		assert.equal(created.body.createdBy, 'teacher@example.com');
		assert.equal(created.body.createdByName, 'Question Teacher');
		const id = created.body._id;

		assert.deepEqual(
			await request(server.baseUrl, '/questions/subjects', { token: teacherToken }),
			{ status: 200, body: { subjects: ['geography'] } },
		);
		assert.equal((await request(server.baseUrl, '/questions/subjects')).status, 401);
		assert.equal(
			(await request(server.baseUrl, '/questions/subjects', { token: studentToken })).status,
			403,
		);

		const listed = await request(server.baseUrl, '/questions?topic=%20GEOGRAPHY%20', {
			token: teacherToken,
		});
		assert.equal(listed.status, 200);
		assert.equal(listed.body.total, 1);
		assert.equal(listed.body.questions.length, 1);

		const invalidUpdate = await request(server.baseUrl, `/questions/${id}`, {
			method: 'PUT',
			token: teacherToken,
			body: { options: ['A', 'B'], correctIndex: 4, createdBy: 'attacker@example.com' },
		});
		assert.equal(invalidUpdate.status, 400);

		const updated = await request(server.baseUrl, `/questions/${id}`, {
			method: 'PUT',
			token: teacherToken,
			body: {
				topic: ' History ',
				createdBy: 'attacker@example.com',
				createdByName: 'Attacker',
			},
		});
		assert.equal(updated.status, 200);
		assert.equal(updated.body.topic, 'history');
		assert.equal(updated.body.createdBy, 'teacher@example.com');
		assert.equal(updated.body.createdByName, 'Question Teacher');
		assert.equal((await request(server.baseUrl, '/questions/not-an-id', {
			token: teacherToken,
		})).status, 400);
		assert.equal((await request(server.baseUrl, '/questions/000000000000000000000099', {
			token: teacherToken,
		})).status, 404);
		assert.equal((await request(server.baseUrl, `/questions/${id}`, {
			method: 'DELETE',
			token: teacherToken,
		})).status, 200);
		assert.equal((await request(server.baseUrl, `/questions/${id}`, {
			method: 'DELETE',
			token: teacherToken,
		})).status, 404);
	});

	it('isolates question reads and writes by organization', async () => {
		const createQuestion = async (token, text) =>
			request(server.baseUrl, '/questions', {
				method: 'POST',
				token,
				body: { text, options: ['A', 'B'], correctIndex: 0, topic: 'math' },
			});
		const nimsQuestion = await createQuestion(orgOneTeacherToken, 'NIMS question');
		const ghrceQuestion = await createQuestion(orgTwoTeacherToken, 'GHRCE question');
		assert.equal(nimsQuestion.body.organizationId, 'nims');
		assert.equal(ghrceQuestion.body.organizationId, 'ghrce');

		assert.deepEqual(
			(await request(server.baseUrl, '/questions', {
				token: orgOneTeacherToken,
			})).body.questions.map(({ text }) => text),
			['NIMS question'],
		);
		assert.equal((await request(
			server.baseUrl,
			`/questions/${nimsQuestion.body._id}`,
			{ token: orgTwoTeacherToken },
		)).status, 404);
		assert.equal((await request(
			server.baseUrl,
			`/questions/${nimsQuestion.body._id}`,
			{
				method: 'PUT',
				token: orgTwoTeacherToken,
				body: { text: 'Changed by another organization' },
			},
		)).status, 404);
		assert.equal((await request(
			server.baseUrl,
			`/questions/${nimsQuestion.body._id}`,
			{ method: 'DELETE', token: orgTwoTeacherToken },
		)).status, 404);

		const internalAnswers = await request(server.baseUrl, '/questions/internal/answers', {
			method: 'POST',
			internalKey: process.env.INTERNAL_API_KEY,
			body: {
				ids: [nimsQuestion.body._id, ghrceQuestion.body._id],
				organizationId: 'nims',
			},
		});
		assert.deepEqual(internalAnswers.body.map(({ _id }) => _id), [
			nimsQuestion.body._id,
		]);
	});

	it('validates a question batch before importing it under the authenticated teacher', async () => {
		const imported = await request(server.baseUrl, '/questions/bulk', {
			method: 'POST',
			token: orgOneTeacherToken,
			body: {
				topic: ' Math ',
				questions: [
					{
						text: 'First CSV question',
						options: ['A', 'B', 'C', 'D'],
						correctIndex: 1,
						tags: ['Algebra'],
						createdBy: 'attacker@example.com',
					},
					{
						text: 'Second CSV question',
						options: ['A', 'B', 'C', 'D'],
						correctIndex: 3,
					},
				],
			},
		});
		assert.equal(imported.status, 201);
		assert.equal(imported.body.questions.length, 2);
		assert.deepEqual(imported.body.questions.map(({ text, topic, createdBy, organizationId }) => ({
			text,
			topic,
			createdBy,
			organizationId,
		})), [
			{
				text: 'First CSV question',
				topic: 'math',
				createdBy: 'teacher@nims.com',
				organizationId: 'nims',
			},
			{
				text: 'Second CSV question',
				topic: 'math',
				createdBy: 'teacher@nims.com',
				organizationId: 'nims',
			},
		]);

		const invalidBatch = await request(server.baseUrl, '/questions/bulk', {
			method: 'POST',
			token: orgOneTeacherToken,
			body: {
				topic: 'math',
				questions: [
					{
						text: 'Would be valid alone',
						options: ['A', 'B', 'C', 'D'],
						correctIndex: 0,
					},
					{
						text: 'Invalid option count',
						options: ['A', 'B', 'C'],
						correctIndex: 0,
					},
				],
			},
		});
		assert.equal(invalidBatch.status, 400);
		assert.equal(createManyCalls, 1);
		assert.equal(questions.length, 2);
	});

	it('normalizes, filters, and enforces organization-scoped question tag permissions', async () => {
		const createTaggedQuestion = (text, tags) =>
			request(server.baseUrl, '/questions', {
				method: 'POST',
				token: orgOneTeacherToken,
				body: {
					text,
					options: ['A', 'B'],
					correctIndex: 0,
					topic: 'math',
					tags,
				},
			});
		const first = await createTaggedQuestion('Linear systems', [' Algebra ', 'core   skills']);
		await createTaggedQuestion('Linear geometry', ['geometry']);
		const both = await createTaggedQuestion('Linear mixed practice', ['algebra', 'geometry']);
		assert.equal(first.status, 201);
		assert.deepEqual(first.body.tags, ['algebra', 'core skills']);
		assert.deepEqual(await request(server.baseUrl, '/questions/tags?topic=math', {
			token: orgOneTeacherToken,
		}), {
			status: 200,
			body: { tags: ['algebra', 'core skills', 'geometry'] },
		});

		const anyMatch = await request(
			server.baseUrl,
			'/questions?topic=math&search=LINEAR&tags=algebra&tags=geometry&tagMatch=any',
			{ token: orgOneTeacherToken },
		);
		assert.equal(anyMatch.status, 200);
		assert.equal(anyMatch.body.total, 3);
		const allMatch = await request(
			server.baseUrl,
			'/questions?topic=math&search=linear&tags=algebra&tags=geometry&tagMatch=all',
			{ token: orgOneTeacherToken },
		);
		assert.equal(allMatch.body.total, 1);
		assert.equal(allMatch.body.questions[0]._id, both.body._id);
		assert.equal((await request(
			server.baseUrl,
			'/questions?tags=algebra&tags=ALgebra',
			{ token: orgOneTeacherToken },
		)).status, 400);
		assert.equal((await request(
			server.baseUrl,
			'/questions?tags=algebra&tagMatch=xor',
			{ token: orgOneTeacherToken },
		)).status, 400);

		const questionPath = `/questions/${first.body._id}/tags`;
		const colleagueAdd = await request(server.baseUrl, questionPath, {
			method: 'PUT',
			token: orgOneOtherTeacherToken,
			body: { tags: ['algebra', 'core skills', 'review'] },
		});
		assert.equal(colleagueAdd.status, 200);
		assert.deepEqual(colleagueAdd.body.tags, ['algebra', 'core skills', 'review']);
		assert.equal((await request(server.baseUrl, questionPath, {
			method: 'PUT',
			token: orgOneOtherTeacherToken,
			body: { tags: ['algebra'] },
		})).status, 403);

		const ownerRemove = await request(server.baseUrl, questionPath, {
			method: 'PUT',
			token: orgOneTeacherToken,
			body: { tags: ['algebra', 'review'] },
		});
		assert.equal(ownerRemove.status, 200);
		const textEdit = await request(
			server.baseUrl,
			`/questions/${first.body._id}`,
			{
				method: 'PUT',
				token: orgOneTeacherToken,
				body: { text: 'Updated linear systems' },
			},
		);
		assert.equal(textEdit.status, 200);
		assert.deepEqual(textEdit.body.tags, ['algebra', 'review']);
		const adminRemove = await request(server.baseUrl, questionPath, {
			method: 'PUT',
			token: orgOneAdminToken,
			body: { tags: ['algebra'] },
		});
		assert.equal(adminRemove.status, 200);
		const productAdminRemove = await request(server.baseUrl, questionPath, {
			method: 'PUT',
			token: adminToken,
			body: { tags: [] },
		});
		assert.equal(productAdminRemove.status, 403);
		assert.equal((await request(server.baseUrl, '/questions', {
			token: adminToken,
		})).status, 403);
		assert.equal((await request(server.baseUrl, '/questions/tags', {
			token: adminToken,
		})).status, 403);
		assert.equal((await request(server.baseUrl, '/questions', {
			method: 'POST',
			token: adminToken,
			body: {
				text: 'Product admin question',
				options: ['A', 'B'],
				correctIndex: 0,
			},
		})).status, 403);
		assert.deepEqual((await request(server.baseUrl, `/questions/${first.body._id}`, {
			token: orgOneTeacherToken,
		})).body.tags, ['algebra']);
		assert.equal((await request(server.baseUrl, questionPath, {
			method: 'PUT',
			token: orgTwoTeacherToken,
			body: { tags: ['other'] },
		})).status, 404);
		assert.equal((await request(server.baseUrl, '/questions/tags', {
			token: orgTwoTeacherToken,
		})).body.tags.includes('geometry'), false);

		const invalidTags = await request(server.baseUrl, '/questions', {
			method: 'POST',
			token: orgOneTeacherToken,
			body: {
				text: 'Invalid tags',
				options: ['A', 'B'],
				correctIndex: 0,
				tags: Array.from({ length: 11 }, (_, index) => `tag${index}`),
			},
		});
		assert.equal(invalidTags.status, 400);
		const unsupportedCharacters = await request(server.baseUrl, '/questions', {
			method: 'POST',
			token: orgOneTeacherToken,
			body: {
				text: 'Invalid tag characters',
				options: ['A', 'B'],
				correctIndex: 0,
				tags: ['algebra/tag'],
			},
		});
		assert.equal(unsupportedCharacters.status, 400);
	});

	it('protects internal APIs and never exposes correct answers in random questions', async () => {
		await questionRepository.create({
			text: 'Two plus two?',
			options: ['Four', 'Five'],
			correctIndex: 0,
			topic: 'math',
			createdBy: 'teacher@example.com',
		});

		assert.equal((await request(server.baseUrl, '/questions/internal/count')).status, 401);
		assert.equal((await request(server.baseUrl, '/questions/internal/count', {
			internalKey: 'wrong',
		})).status, 401);
		assert.equal((await request(server.baseUrl, '/questions/internal/random?count=0', {
			internalKey: process.env.INTERNAL_API_KEY,
		})).status, 400);

		const random = await request(server.baseUrl, '/questions/internal/random?count=2&topic=%20MATH%20', {
			internalKey: process.env.INTERNAL_API_KEY,
		});
		assert.equal(random.status, 200);
		assert.equal(random.body.questions.length, 1);
		assert.equal(random.body.available, 1);
		assert.ok(!('correctIndex' in random.body.questions[0]));

		const selected = await request(server.baseUrl, '/questions/internal/selected', {
			method: 'POST',
			internalKey: process.env.INTERNAL_API_KEY,
			body: { ids: [random.body.questions[0]._id] },
		});
		assert.equal(selected.status, 200);
		assert.deepEqual(selected.body.questions, [{
			_id: random.body.questions[0]._id,
			text: 'Two plus two?',
			options: ['Four', 'Five'],
			topic: 'math',
		}]);
		assert.ok(!('correctIndex' in selected.body.questions[0]));
		assert.equal((await request(server.baseUrl, '/questions/internal/selected', {
			method: 'POST',
			body: { ids: [random.body.questions[0]._id] },
		})).status, 401);

		assert.equal((await request(server.baseUrl, '/questions/internal/selected', {
			method: 'POST',
			internalKey: process.env.INTERNAL_API_KEY,
			body: { ids: ['invalid'] },
		})).status, 400);

		const count = await request(server.baseUrl, '/questions/internal/count?topic=%20MATH%20', {
			internalKey: process.env.INTERNAL_API_KEY,
		});
		assert.deepEqual(count, { status: 200, body: { available: 1 } });

		const invalidAnswers = await request(server.baseUrl, '/questions/internal/answers', {
			method: 'POST',
			internalKey: process.env.INTERNAL_API_KEY,
			body: { ids: ['not-an-object-id'] },
		});
		assert.equal(invalidAnswers.status, 400);

		const answers = await request(server.baseUrl, '/questions/internal/answers', {
			method: 'POST',
			internalKey: process.env.INTERNAL_API_KEY,
			body: { ids: [random.body.questions[0]._id] },
		});
		assert.deepEqual(answers, {
			status: 200,
			body: [{ _id: random.body.questions[0]._id, correctIndex: 0 }],
		});
	});

	it('returns sanitized server errors when database operations fail', async () => {
		failCount = true;
		const errors = [];
		const originalConsoleError = console.error;
		console.error = (...args) => errors.push(args);
		let response;
		try {
			response = await request(server.baseUrl, '/questions/internal/count', {
				internalKey: process.env.INTERNAL_API_KEY,
			});
		} finally {
			console.error = originalConsoleError;
		}
		assert.deepEqual(response, {
			status: 500,
			body: { error: 'Internal server error' },
		});
		assert.equal(errors.length, 1);
	});
});
