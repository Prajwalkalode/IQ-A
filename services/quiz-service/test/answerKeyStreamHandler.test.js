const assert = require('node:assert/strict');
const { it } = require('node:test');
const { processRecords } = require('../src/services/answerKeyStreamHandler');

function image(version, questionIds = ['q1', 'q2']) {
	return {
		quizId: { S: 'math-quiz' },
		answerKeyVersion: { N: String(version) },
		questionIds: { L: questionIds.map((questionId) => ({ S: questionId })) },
		organizationId: { S: 'org-1' },
	};
}

it('queues a signed answer key only when a quiz answer-key version changes', async () => {
	const questions = [];
	const encrypted = [];
	const queued = [];

	await processRecords({
		Records: [
			{
				eventSource: 'aws:dynamodb',
				eventName: 'INSERT',
				dynamodb: { NewImage: image(1) },
			},
			{
				eventSource: 'aws:dynamodb',
				eventName: 'MODIFY',
				dynamodb: { OldImage: image(1), NewImage: image(1) },
			},
			{
				eventSource: 'aws:dynamodb',
				eventName: 'MODIFY',
				dynamodb: { OldImage: image(1), NewImage: image(2, ['q3']) },
			},
		],
	}, {
		getAnswers: async (...input) => {
			questions.push(input);
			return [{ _id: 'q1', correctIndex: 1 }];
		},
		encrypt: async (input) => {
			encrypted.push(input);
			return `encrypted:${input.quizId}:v${input.version}`;
		},
		enqueue: async (input) => queued.push(input),
	});

	assert.deepEqual(questions, [
		[['q1', 'q2'], 'org-1'],
		[['q3'], 'org-1'],
	]);
	assert.deepEqual(encrypted.map(({ quizId, version }) => ({ quizId, version })), [
		{ quizId: 'math-quiz', version: 1 },
		{ quizId: 'math-quiz', version: 2 },
	]);
	assert.deepEqual(queued, [
		{ quizId: 'math-quiz', version: 1, payload: 'encrypted:math-quiz:v1' },
		{ quizId: 'math-quiz', version: 2, payload: 'encrypted:math-quiz:v2' },
	]);
});

it('propagates queue failures so the stream event is retried', async () => {
	await assert.rejects(
		processRecords({
			Records: [{
				eventSource: 'aws:dynamodb',
				eventName: 'INSERT',
				dynamodb: { NewImage: image(1) },
			}],
		}, {
			getAnswers: async () => [{ _id: 'q1', correctIndex: 1 }],
			encrypt: async () => 'armored-payload',
			enqueue: async () => {
				throw new Error('SQS unavailable');
			},
		}),
		/SQS unavailable/,
	);
});
