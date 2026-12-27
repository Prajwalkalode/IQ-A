const assert = require('node:assert/strict');
const { after, it } = require('node:test');
const { SendMessageCommand, SQSClient } = require('@aws-sdk/client-sqs');
const { mockClient } = require('aws-sdk-client-mock');

process.env.AWS_REGION = 'ap-south-1';
process.env.ANSWER_KEY_DELIVERY_QUEUE_URL = 'https://sqs.example.test/answer-key-delivery';

const sqsMock = mockClient(SQSClient);
const { enqueueEncryptedAnswerKey } = require('../src/services/answerKeyQueueClient');

after(() => sqsMock.restore());

it('sends the encrypted answer key to the configured SQS queue', async () => {
	const answerKey = { quizId: 'math-quiz', version: 1, payload: 'armored-payload' };
	sqsMock.on(SendMessageCommand).resolves({});

	await enqueueEncryptedAnswerKey(answerKey);

	assert.deepEqual(sqsMock.commandCalls(SendMessageCommand)[0].args[0].input, {
		QueueUrl: process.env.ANSWER_KEY_DELIVERY_QUEUE_URL,
		MessageBody: JSON.stringify(answerKey),
	});
});
