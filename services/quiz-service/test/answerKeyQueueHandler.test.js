const assert = require('node:assert/strict');
const { it } = require('node:test');
const { processQueueRecords } = require('../src/services/answerKeyQueueHandler');

it('uploads encrypted answer-key objects from SQS messages', async () => {
	const uploaded = [];
	const answerKey = { quizId: 'math-quiz', version: 2, payload: 'armored-payload' };

	await processQueueRecords({
		Records: [{
			eventSource: 'aws:sqs',
			body: JSON.stringify(answerKey),
		}],
	}, {
		upload: async (input) => uploaded.push(input),
	});

	assert.deepEqual(uploaded, [answerKey]);
});

it('rejects malformed queue messages so SQS can retry or dead-letter them', async () => {
	await assert.rejects(
		processQueueRecords({
			Records: [{
				eventSource: 'aws:sqs',
				body: JSON.stringify({ quizId: 'math-quiz', version: 1 }),
			}],
		}, { upload: async () => assert.fail('invalid messages must not upload') }),
		/invalid payload/,
	);
});
