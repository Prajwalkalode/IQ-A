const { SendMessageCommand, SQSClient } = require('@aws-sdk/client-sqs');

const sqsClient = new SQSClient({});

async function enqueueEncryptedAnswerKey(answerKey) {
	const queueUrl = process.env.ANSWER_KEY_DELIVERY_QUEUE_URL;
	if (!queueUrl) {
		throw new Error('ANSWER_KEY_DELIVERY_QUEUE_URL is not configured');
	}

	await sqsClient.send(
		new SendMessageCommand({
			QueueUrl: queueUrl,
			MessageBody: JSON.stringify(answerKey),
		}),
	);
}

module.exports = { enqueueEncryptedAnswerKey };
