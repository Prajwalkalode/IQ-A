const assert = require('node:assert/strict');
const { after, beforeEach, describe, it } = require('node:test');
const {
	DeleteCommand,
	DynamoDBDocumentClient,
	GetCommand,
	PutCommand,
	ScanCommand,
	TransactWriteCommand,
	UpdateCommand,
} = require('@aws-sdk/lib-dynamodb');
const { mockClient } = require('aws-sdk-client-mock');

process.env.AWS_REGION = 'ap-south-1';
process.env.QUESTIONS_TABLE = 'questions-test';

const documentClientMock = mockClient(DynamoDBDocumentClient);
const questionRepository = require('../src/repositories/questionRepository');

beforeEach(() => {
	documentClientMock.reset();
});

after(() => {
	documentClientMock.restore();
});

describe('question repository', () => {
	it('conditionally creates normalized questions with ISO timestamps', async () => {
		documentClientMock.on(PutCommand).resolves({});

		const question = await questionRepository.create({
			text: '  Question? ',
			options: [' A ', 'B'],
			correctIndex: '0',
			topic: ' Math ',
			tags: [' Algebra ', 'core   skills'],
			createdBy: 'teacher@example.com',
			createdByName: '  Question Teacher  ',
		});
		const input = documentClientMock.commandCalls(PutCommand)[0].args[0].input;

		assert.equal(question.text, 'Question?');
		assert.deepEqual(question.options, ['A', 'B']);
		assert.equal(question.correctIndex, 0);
		assert.equal(question.topic, 'math');
		assert.deepEqual(question.tags, ['algebra', 'core skills']);
		assert.equal(question.createdByName, 'Question Teacher');
		assert.equal(question._id, input.Item.questionId);
		assert.equal(typeof question.createdAt, 'string');
		assert.equal(question.createdAt, question.updatedAt);
		assert.equal(input.TableName, 'questions-test');
		assert.equal(input.ConditionExpression, 'attribute_not_exists(#questionId)');
		assert.deepEqual(input.ExpressionAttributeNames, {
			'#questionId': 'questionId',
		});
	});

	it('atomically imports normalized four-option questions with tenant metadata', async () => {
		documentClientMock.on(TransactWriteCommand).resolves({});
		const imported = await questionRepository.createMany([
			{
				text: '  First question? ',
				options: [' A ', 'B', 'C', 'D'],
				correctIndex: 2,
				topic: ' Math ',
				tags: [' Algebra '],
				createdBy: 'teacher@example.com',
				createdByName: '  Question Teacher  ',
				organizationId: ' NIMS ',
			},
			{
				text: 'Second question?',
				options: ['A', 'B', 'C', 'D'],
				correctIndex: 0,
				topic: 'math',
				createdBy: 'teacher@example.com',
				organizationId: 'nims',
			},
		]);

		assert.equal(imported.length, 2);
		assert.equal(imported[0].text, 'First question?');
		assert.deepEqual(imported[0].tags, ['algebra']);
		assert.equal(imported[0].organizationId, 'nims');
		assert.equal(imported[0].createdByName, 'Question Teacher');
		assert.equal(imported[0].createdAt, imported[0].updatedAt);
		assert.equal(imported[0].createdAt, imported[1].createdAt);

		const transaction = documentClientMock.commandCalls(TransactWriteCommand)[0].args[0].input;
		assert.equal(transaction.TransactItems.length, 2);
		assert.ok(transaction.TransactItems.every(({ Put }) =>
			Put.TableName === 'questions-test' &&
			Put.ConditionExpression === 'attribute_not_exists(#questionId)' &&
			Put.ExpressionAttributeNames['#questionId'] === 'questionId',
		));
	});

	it('rejects invalid bulk questions before issuing a DynamoDB transaction', async () => {
		await assert.rejects(questionRepository.createMany([{
			text: 'Invalid options',
			options: ['A', 'B', 'C'],
			correctIndex: 0,
			createdBy: 'teacher@example.com',
		}]));
		await assert.rejects(questionRepository.createMany([{
			text: 'x'.repeat(350_000),
			options: ['A', 'B', 'C', 'D'],
			correctIndex: 0,
			createdBy: 'teacher@example.com',
		}]));
		assert.equal(documentClientMock.commandCalls(TransactWriteCommand).length, 0);
	});

	it('rejects invalid question data', async () => {
		await assert.rejects(
			questionRepository.create({
				text: ' ',
				options: ['A'],
				correctIndex: 3,
				createdBy: 'teacher@example.com',
			}),
		);
		assert.equal(documentClientMock.commandCalls(PutCommand).length, 0);
	});

	it('filters question pages by case-insensitive text and any/all normalized tags', async () => {
		documentClientMock.on(ScanCommand).resolves({
			Items: [
				{
					questionId: '1',
					text: 'Linear algebra',
					tags: ['algebra', 'core'],
					createdAt: '2025-01-03',
				},
				{
					questionId: '2',
					text: 'Linear geometry',
					tags: ['geometry'],
					createdAt: '2025-01-02',
				},
				{
					questionId: '3',
					text: 'Linear mix',
					tags: ['algebra', 'geometry'],
					createdAt: '2025-01-01',
				},
			],
		});

		const any = await questionRepository.list({
			search: 'LINEAR',
			tags: ['algebra', 'geometry'],
			tagMatch: 'any',
			page: 1,
			limit: 10,
		});
		assert.equal(any.total, 3);
		const all = await questionRepository.list({
			search: 'linear',
			tags: ['algebra', 'geometry'],
			tagMatch: 'all',
			page: 1,
			limit: 10,
		});
		assert.deepEqual(all.questions.map(({ _id }) => _id), ['3']);
		assert.equal(all.total, 1);
	});

	it('lists unique tags using tenant and subject-scoped consistent scans', async () => {
		documentClientMock.on(ScanCommand).resolves({
			Items: [
				{ questionId: '1', topic: 'math', organizationId: 'nims', tags: ['algebra', 'core'] },
				{ questionId: '2', topic: 'math', organizationId: 'nims', tags: ['core'] },
			],
		});
		assert.deepEqual(await questionRepository.listTags('nims', 'math'), ['algebra', 'core']);
		const input = documentClientMock.commandCalls(ScanCommand)[0].args[0].input;
		assert.equal(input.ConsistentRead, true);
		assert.equal(input.FilterExpression, '#topic = :topic AND #organizationId = :organizationId');
	});

	it('reads by id consistently and maps the DynamoDB key to the API id', async () => {
		documentClientMock
			.on(GetCommand)
			.resolves({ Item: { questionId: 'a'.repeat(24), text: 'Question' } });

		assert.deepEqual(await questionRepository.findById('A'.repeat(24)), {
			_id: 'a'.repeat(24),
			text: 'Question',
		});
		assert.deepEqual(documentClientMock.commandCalls(GetCommand)[0].args[0].input, {
			TableName: 'questions-test',
			Key: { questionId: 'a'.repeat(24) },
			ConsistentRead: true,
		});
	});

	it('reads selected questions consistently and preserves the requested order', async () => {
		const firstId = 'a'.repeat(24);
		const secondId = 'b'.repeat(24);
		documentClientMock
			.on(GetCommand, { Key: { questionId: firstId } })
			.resolves({ Item: { questionId: firstId, text: 'First' } });
		documentClientMock
			.on(GetCommand, { Key: { questionId: secondId } })
			.resolves({ Item: { questionId: secondId, text: 'Second' } });

		assert.deepEqual(await questionRepository.findByIds([secondId, firstId]), [
			{ _id: secondId, text: 'Second' },
			{ _id: firstId, text: 'First' },
		]);
		const calls = documentClientMock.commandCalls(GetCommand);
		assert.equal(calls.length, 2);
		assert.ok(calls.every(({ args }) => args[0].input.ConsistentRead === true));
	});

	it('consistently scans with aliased topic filtering and paginates results', async () => {
		documentClientMock
			.on(ScanCommand)
			.resolvesOnce({
				Items: [{ questionId: '1', text: 'One', createdAt: '2025-01-01' }],
				LastEvaluatedKey: { questionId: '1' },
			})
			.resolves({
				Items: [{ questionId: '2', text: 'Two', createdAt: '2025-01-02' }],
			});

		const result = await questionRepository.list({ topic: 'math', page: 1, limit: 1 });
		const calls = documentClientMock.commandCalls(ScanCommand);

		assert.equal(calls.length, 2);
		assert.equal(calls[0].args[0].input.ConsistentRead, true);
		assert.equal(calls[0].args[0].input.FilterExpression, '#topic = :topic');
		assert.deepEqual(calls[0].args[0].input.ExpressionAttributeNames, {
			'#topic': 'topic',
		});
		assert.deepEqual(result, {
			questions: [{ _id: '2', text: 'Two', createdAt: '2025-01-02' }],
			total: 2,
		});
	});

	it('lists unique normalized subjects from a consistent paginated scan', async () => {
		documentClientMock
			.on(ScanCommand)
			.resolvesOnce({
				Items: [{ questionId: '1', topic: ' Mathematics ' }, { questionId: '2', topic: 'science' }],
				LastEvaluatedKey: { questionId: '2' },
			})
			.resolves({
				Items: [{ questionId: '3', topic: 'mathematics' }, { questionId: '4', text: 'No topic' }],
			});

		assert.deepEqual(await questionRepository.listTopics(), ['mathematics', 'science']);
		const calls = documentClientMock.commandCalls(ScanCommand);
		assert.equal(calls.length, 2);
		assert.equal(calls[0].args[0].input.ConsistentRead, true);
		assert.equal(calls[1].args[0].input.ConsistentRead, true);
	});

	it('randomly samples questions and returns the available count', async () => {
		documentClientMock.on(ScanCommand).resolves({
			Items: [
				{ questionId: '1', text: 'One', options: ['A', 'B'] },
				{ questionId: '2', text: 'Two', options: ['A', 'B'] },
			],
		});

		const result = await questionRepository.findRandomByTopic('math', 1);
		assert.equal(result.available, 2);
		assert.equal(result.questions.length, 1);
		assert.ok(['1', '2'].includes(result.questions[0]._id));
		assert.deepEqual(result.questions[0].options, ['A', 'B']);
		assert.equal('correctIndex' in result.questions[0], false);
	});

	it('uses aliased attributes in updates and returns the updated question', async () => {
		documentClientMock.on(GetCommand).resolves({
			Item: {
				questionId: 'a'.repeat(24),
				_id: 'a'.repeat(24),
				text: 'Old question',
				options: ['A', 'B'],
				correctIndex: 0,
				topic: 'math',
				createdBy: 'teacher@example.com',
				createdAt: '2025-01-01T00:00:00.000Z',
				__v: 0,
			},
		});
		documentClientMock.on(UpdateCommand).resolves({
			Attributes: { questionId: 'a'.repeat(24), text: 'New question' },
		});

		assert.deepEqual(
			await questionRepository.update('a'.repeat(24), {
				text: 'New question',
				options: ['A', 'B'],
				correctIndex: 0,
				topic: 'math',
				createdBy: 'teacher@example.com',
			}),
			{ _id: 'a'.repeat(24), text: 'New question' },
		);
		const input = documentClientMock.commandCalls(UpdateCommand)[0].args[0].input;
		assert.equal(input.ConditionExpression, 'attribute_exists(#questionId)');
		assert.equal(input.ExpressionAttributeNames['#field0'], 'text');
		assert.equal(input.ExpressionAttributeNames['#field1'], 'options');
		assert.equal(input.ExpressionAttributeNames['#field2'], 'correctIndex');
		assert.equal(input.ExpressionAttributeNames['#field3'], 'topic');
		assert.equal(input.ExpressionAttributeNames['#updatedAt'], 'updatedAt');
		assert.equal(input.ExpressionAttributeNames['#version'], '__v');
	});

	it('updates tags with optimistic version and organization conditions', async () => {
		documentClientMock.on(UpdateCommand).resolves({
			Attributes: {
				questionId: 'a'.repeat(24),
				tags: ['algebra'],
				__v: 1,
			},
		});
		const updated = await questionRepository.updateTags(
			'a'.repeat(24),
			[' Algebra '],
			'nims',
			0,
		);
		assert.deepEqual(updated.tags, ['algebra']);
		const input = documentClientMock.commandCalls(UpdateCommand)[0].args[0].input;
		assert.equal(
			input.ConditionExpression,
			'attribute_exists(#questionId) AND #organizationId = :organizationId AND #version = :expectedVersion',
		);
		assert.equal(input.ExpressionAttributeNames['#tags'], 'tags');
		assert.equal(input.ExpressionAttributeNames['#updatedAt'], 'updatedAt');
		assert.equal(input.ExpressionAttributeNames['#version'], '__v');
		assert.equal(input.ExpressionAttributeValues[':expectedVersion'], 0);
		assert.match(input.UpdateExpression, /#version = if_not_exists/);
	});

	it('conditionally deletes a question and returns the removed item', async () => {
		documentClientMock.on(DeleteCommand).resolves({
			Attributes: { questionId: 'a'.repeat(24), text: 'Question' },
		});

		assert.deepEqual(await questionRepository.deleteById('a'.repeat(24)), {
			_id: 'a'.repeat(24),
			text: 'Question',
		});
		const input = documentClientMock.commandCalls(DeleteCommand)[0].args[0].input;
		assert.equal(input.ConditionExpression, 'attribute_exists(#questionId)');
		assert.deepEqual(input.ExpressionAttributeNames, {
			'#questionId': 'questionId',
		});
	});
});
