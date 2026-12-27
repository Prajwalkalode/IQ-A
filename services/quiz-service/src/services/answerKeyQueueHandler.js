const { uploadEncryptedAnswerKey } = require('./azureBlobClient');

function parseAnswerKeyMessage(record) {
	let answerKey;
	try {
		answerKey = JSON.parse(record.body);
	} catch (error) {
		throw new Error('Answer-key queue message is not valid JSON', { cause: error });
	}

	if (
		!answerKey ||
		typeof answerKey.quizId !== 'string' ||
		!answerKey.quizId ||
		!Number.isSafeInteger(answerKey.version) ||
		answerKey.version < 1 ||
		typeof answerKey.payload !== 'string' ||
		!answerKey.payload
	) {
		throw new Error('Answer-key queue message has an invalid payload');
	}
	return answerKey;
}

async function processQueueRecords(event, { upload = uploadEncryptedAnswerKey } = {}) {
	for (const record of event.Records || []) {
		if (record.eventSource !== 'aws:sqs') {
			continue;
		}
		await upload(parseAnswerKeyMessage(record));
	}
}

module.exports = { processQueueRecords };
