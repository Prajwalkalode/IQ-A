const { markUploaded } = require('../repositories/quizAnswerKeyRepository');
const { uploadEncryptedAnswerKey } = require('./azureBlobClient');

function stringValue(image, attribute) {
	const value = image?.[attribute]?.S;
	if (typeof value !== 'string' || !value) {
		throw new Error(`Answer-key stream record is missing ${attribute}`);
	}
	return value;
}

function numberValue(image, attribute) {
	const value = Number(image?.[attribute]?.N);
	if (!Number.isSafeInteger(value) || value < 1) {
		throw new Error(`Answer-key stream record has an invalid ${attribute}`);
	}
	return value;
}

async function processRecords(
	event,
	{ upload = uploadEncryptedAnswerKey, mark = markUploaded } = {},
) {
	for (const record of event.Records || []) {
		if (record.eventSource !== 'aws:dynamodb' || record.eventName !== 'INSERT') {
			continue;
		}
		const image = record.dynamodb?.NewImage;
		const quizId = stringValue(image, 'quizId');
		const version = numberValue(image, 'version');
		const payload = stringValue(image, 'payload');

		await upload({ quizId, version, payload });
		await mark(quizId, version);
	}
}

module.exports = { processRecords };
