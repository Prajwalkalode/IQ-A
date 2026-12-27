const assert = require('node:assert/strict');
const { after, beforeEach, describe, it } = require('node:test');
const { DynamoDBDocumentClient } = require('@aws-sdk/lib-dynamodb');
const {
	GetCommand,
	PutCommand,
	QueryCommand,
	ScanCommand,
	TransactWriteCommand,
	UpdateCommand,
} = require('@aws-sdk/lib-dynamodb');
const { mockClient } = require('aws-sdk-client-mock');

process.env.AWS_REGION = 'ap-south-1';
process.env.QUIZ_SESSIONS_TABLE = 'quiz-sessions-test';
process.env.QUIZ_ASSIGNMENTS_TABLE = 'quiz-assignments-test';
process.env.QUIZ_ANSWER_KEYS_TABLE = 'quiz-answer-keys-test';

const documentClientMock = mockClient(DynamoDBDocumentClient);
const quizAssignmentRepository = require('../src/repositories/quizAssignmentRepository');
const quizSessionRepository = require('../src/repositories/quizSessionRepository');

beforeEach(() => {
	documentClientMock.reset();
});

after(() => {
	documentClientMock.restore();
});

describe('quiz session repository', () => {
	it('reads a quiz session consistently from the configured table', async () => {
		documentClientMock.on(GetCommand).resolves({ Item: { quizId: 'math-quiz' } });

		assert.deepEqual(await quizSessionRepository.findByQuizId('math-quiz'), {
			quizId: 'math-quiz',
		});
		assert.deepEqual(documentClientMock.commandCalls(GetCommand)[0].args[0].input, {
			TableName: 'quiz-sessions-test',
			Key: { quizId: 'math-quiz' },
			ConsistentRead: true,
		});
	});

	it('atomically creates a quiz and its encrypted first answer-key version', async () => {
		documentClientMock.on(TransactWriteCommand).resolves({});

		const created = await quizSessionRepository.createWithAnswerKey({
			quizId: ' Math-Quiz ',
			questionCount: '2',
			questionIds: ['a'.repeat(24), 'b'.repeat(24)],
			createdBy: 'teacher@example.com',
		}, 'armored-answer-key');
		const input = documentClientMock.commandCalls(TransactWriteCommand)[0].args[0].input;

		assert.equal(created.quizId, 'math-quiz');
		assert.equal(created.questionCount, 2);
		assert.equal(created.revealScore, false);
		assert.equal(created.isActive, true);
		assert.deepEqual(created.questionIds, ['a'.repeat(24), 'b'.repeat(24)]);
		assert.equal(created.answerKeyVersion, 1);
		assert.equal(created.questionSnapshotVersion, 0);
		assert.equal(created.questionSnapshotsSyncedVersion, 0);
		assert.equal(typeof created.createdAt, 'string');
		assert.equal(created.createdAt, created.updatedAt);
		assert.equal(input.TransactItems[0].Put.TableName, 'quiz-sessions-test');
		assert.equal(input.TransactItems[0].Put.ConditionExpression, 'attribute_not_exists(#quizId)');
		assert.deepEqual(input.TransactItems[0].Put.Item.questionIds, ['a'.repeat(24), 'b'.repeat(24)]);
		assert.equal(input.TransactItems[1].Put.TableName, 'quiz-answer-keys-test');
		assert.deepEqual(input.TransactItems[1].Put.Item, {
			quizId: 'math-quiz',
			version: 1,
			payload: 'armored-answer-key',
			status: 'pending',
			createdAt: created.createdAt,
		});
	});

	it('queries the creator index in descending order without consistent reads', async () => {
		documentClientMock.on(QueryCommand).resolves({ Items: [] });

		await quizSessionRepository.listByCreator('teacher@example.com');
		const input = documentClientMock.commandCalls(QueryCommand)[0].args[0].input;

		assert.equal(input.IndexName, 'createdBy-createdAt-index');
		assert.equal(input.KeyConditionExpression, '#createdBy = :createdBy');
		assert.deepEqual(input.ExpressionAttributeNames, {
			'#createdBy': 'createdBy',
		});
		assert.equal(input.ScanIndexForward, false);
		assert.equal('ConsistentRead' in input, false);
	});

	it('uses consistent reads for the all-session scan and aliases update attributes', async () => {
		documentClientMock.on(ScanCommand).resolves({ Items: [] });
		await quizSessionRepository.listAll();
		assert.equal(
			documentClientMock.commandCalls(ScanCommand)[0].args[0].input.ConsistentRead,
			true,
		);

		documentClientMock.on(TransactWriteCommand).resolves({});
		const session = {
			quizId: 'math-quiz',
			__v: 4,
			answerKeyVersion: 2,
			revealScore: false,
		};
		const updated = await quizSessionRepository.updateWithAnswerKey(
			session,
			{ revealScore: true },
			'next-armored-key',
		);
		const transaction = documentClientMock.commandCalls(TransactWriteCommand)[0].args[0].input;
		const input = transaction.TransactItems[0].Update;
		assert.equal(updated.answerKeyVersion, 3);
		assert.equal(updated.revealScore, true);
		assert.equal(input.ConditionExpression, 'attribute_exists(#quizId) AND (#version = :expectedVersion OR (attribute_not_exists(#version) AND :expectedVersion = :zero))');
		assert.equal(input.ExpressionAttributeNames['#field0'], 'revealScore');
		assert.equal(input.ExpressionAttributeNames['#field1'], 'answerKeyVersion');
		assert.equal(input.ExpressionAttributeNames['#field2'], 'updatedAt');
		assert.equal(input.ExpressionAttributeNames['#version'], '__v');
		assert.equal(input.ExpressionAttributeValues[':value0'], true);
		assert.equal(transaction.TransactItems[1].Put.Item.version, 3);
		assert.equal(transaction.TransactItems[1].Put.Item.payload, 'next-armored-key');
	});

	it('conditionally advances snapshot targets and records the synchronized version', async () => {
		documentClientMock.on(TransactWriteCommand).resolves({});
		documentClientMock.on(UpdateCommand).resolves({
			Attributes: { quizId: 'math-quiz', questionSnapshotVersion: 1 },
		});
		await quizSessionRepository.updateWithAnswerKey(
			{ quizId: 'math-quiz', __v: 0, answerKeyVersion: 0 },
			{ questionSnapshotVersion: 1, questionSnapshots: [{ questionId: 'q1' }] },
			'armored-answer-key',
		);
		const transaction = documentClientMock.commandCalls(TransactWriteCommand)[0].args[0].input;
		let input = transaction.TransactItems[0].Update;
		assert.match(input.ConditionExpression, /#version = :expectedVersion/);
		assert.equal(input.ExpressionAttributeNames['#field0'], 'questionSnapshotVersion');
		assert.equal(input.ExpressionAttributeValues[':expectedVersion'], 0);

		await quizSessionRepository.markQuestionSnapshotSynced('math-quiz', 1);
		input = documentClientMock.commandCalls(UpdateCommand)[0].args[0].input;
		assert.equal(
			input.ConditionExpression,
			'attribute_exists(#quizId) AND #snapshotVersion = :version',
		);
		assert.equal(input.ExpressionAttributeNames['#syncedVersion'], 'questionSnapshotsSyncedVersion');
		assert.equal(input.ExpressionAttributeValues[':version'], 1);
	});

});

describe('quiz assignment repository', () => {
	it('reads assignments consistently using both table keys', async () => {
		documentClientMock.on(GetCommand).resolves({ Item: { status: 'assigned' } });

		assert.deepEqual(
			await quizAssignmentRepository.findByQuizAndStudent(
				'math-quiz',
				'student@example.com',
			),
			{ status: 'assigned' },
		);
		assert.deepEqual(documentClientMock.commandCalls(GetCommand)[0].args[0].input, {
			TableName: 'quiz-assignments-test',
			Key: {
				quizId: 'math-quiz',
				studentEmail: 'student@example.com',
			},
			ConsistentRead: true,
		});
	});

	it('conditionally creates assignments with normalized keys and ISO timestamps', async () => {
		documentClientMock.on(PutCommand).resolves({});
		const assignment = await quizAssignmentRepository.create({
			quizId: 'MATH-QUIZ',
			studentEmail: 'STUDENT@EXAMPLE.COM',
			questions: [{ questionId: 'q1', text: 'Question', options: ['A', 'B'] }],
		});
		const input = documentClientMock.commandCalls(PutCommand)[0].args[0].input;

		assert.equal(assignment.quizId, 'math-quiz');
		assert.equal(assignment.studentEmail, 'student@example.com');
		assert.equal(assignment.status, 'assigned');
		assert.equal('startedAt' in assignment, false);
		assert.equal(typeof assignment.createdAt, 'string');
		assert.equal(input.ConditionExpression, 'attribute_not_exists(#quizId)');
		assert.deepEqual(input.ExpressionAttributeNames, { '#quizId': 'quizId' });
	});

	it('queries assignments consistently by quiz and uses the student roster index', async () => {
		documentClientMock.on(QueryCommand).resolves({ Items: [] });
		await quizAssignmentRepository.listByQuiz('math-quiz');
		const byQuiz = documentClientMock.commandCalls(QueryCommand)[0].args[0].input;
		assert.equal(byQuiz.KeyConditionExpression, '#quizId = :quizId');
		assert.equal(byQuiz.ConsistentRead, true);

		await quizAssignmentRepository.listByStudent('student@example.com');
		const byStudent = documentClientMock.commandCalls(QueryCommand)[1].args[0].input;
		assert.equal(byStudent.IndexName, 'studentEmail-createdAt-index');
		assert.equal(byStudent.KeyConditionExpression, '#studentEmail = :studentEmail');
		assert.equal(byStudent.ScanIndexForward, false);
		assert.equal('ConsistentRead' in byStudent, false);
	});

	it('marks an assignment started and updates its question snapshot with aliased attributes', async () => {
		documentClientMock.on(UpdateCommand).resolves({
			Attributes: { quizId: 'math-quiz', studentEmail: 'student@example.com' },
		});

		await quizAssignmentRepository.markStarted('math-quiz', 'student@example.com');
		const startInput = documentClientMock.commandCalls(UpdateCommand)[0].args[0].input;
		assert.match(startInput.UpdateExpression, /#startedAt = if_not_exists/);
		assert.equal(startInput.ExpressionAttributeNames['#startedAt'], 'startedAt');
		assert.equal(startInput.ConditionExpression, 'attribute_exists(#quizId) AND attribute_exists(#studentEmail)');

		const questions = [{ questionId: 'q1', text: 'Question', options: ['A', 'B'] }];
		await quizAssignmentRepository.updateQuestions(
			'math-quiz',
			'student@example.com',
			questions,
			1,
			2,
		);
		const updateInput = documentClientMock.commandCalls(UpdateCommand)[1].args[0].input;
		assert.equal(updateInput.ExpressionAttributeNames['#questions'], 'questions');
		assert.equal(updateInput.ExpressionAttributeNames['#snapshotVersion'], 'questionSnapshotVersion');
		assert.equal(updateInput.ExpressionAttributeNames['#answerKeyVersion'], 'answerKeyVersion');
		assert.deepEqual(updateInput.ExpressionAttributeValues[':questions'], questions);
		assert.equal(updateInput.ExpressionAttributeValues[':snapshotVersion'], 1);
		assert.equal(updateInput.ExpressionAttributeValues[':answerKeyVersion'], 2);
		assert.match(updateInput.ConditionExpression, /#answerKeyVersion < :answerKeyVersion/);
	});

	it('conditionally completes an assignment with aliased status and timestamps', async () => {
		documentClientMock.on(UpdateCommand).resolves({
			Attributes: { quizId: 'math-quiz', status: 'completed' },
		});

		assert.deepEqual(
			await quizAssignmentRepository.complete('math-quiz', 'student@example.com'),
			{ quizId: 'math-quiz', status: 'completed' },
		);
		const input = documentClientMock.commandCalls(UpdateCommand)[0].args[0].input;
		assert.equal(
			input.ConditionExpression,
			'#status = :assigned AND attribute_not_exists(#organizationId)',
		);
		assert.equal(input.ExpressionAttributeNames['#status'], 'status');
		assert.equal(input.ExpressionAttributeNames['#organizationId'], 'organizationId');
		assert.equal(input.ExpressionAttributeNames['#completedAt'], 'completedAt');
		assert.equal(input.ExpressionAttributeNames['#updatedAt'], 'updatedAt');
		assert.equal(input.ReturnValues, 'ALL_NEW');
	});

});
