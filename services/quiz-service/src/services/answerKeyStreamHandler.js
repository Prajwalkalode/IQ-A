const { getAnswersByIds } = require('../clients/questionClient');
const { createEncryptedAnswerKey } = require('./answerKeyCrypto');
const { enqueueEncryptedAnswerKey } = require('./answerKeyQueueClient');

function stringValue(image, attribute, field) {
	const value = image?.[attribute]?.S;
	if (typeof value !== 'string' || !value) {
		throw new Error(`Quiz session stream record is missing ${field}`);
	}
	return value;
}

function readVersion(image) {
	const value = image?.answerKeyVersion?.N;
	if (value === undefined) {
		return null;
	}
	const version = Number(value);
	if (!Number.isSafeInteger(version) || version < 1) {
		throw new Error('Quiz session stream record has an invalid answerKeyVersion');
	}
	return version;
}

function questionIdsValue(image) {
	const questionIds = image?.questionIds?.L?.map((item) => item.S);
	if (
		!Array.isArray(questionIds) ||
		questionIds.length === 0 ||
		questionIds.some((questionId) => typeof questionId !== 'string' || !questionId)
	) {
		throw new Error('Quiz session stream record has invalid questionIds');
	}
	return questionIds;
}

async function processRecords(
	event,
	{
		getAnswers = getAnswersByIds,
		encrypt = createEncryptedAnswerKey,
		enqueue = enqueueEncryptedAnswerKey,
	} = {},
) {
	for (const record of event.Records || []) {
		if (
			record.eventSource !== 'aws:dynamodb' ||
			!['INSERT', 'MODIFY'].includes(record.eventName)
		) {
			continue;
		}
		const image = record.dynamodb?.NewImage;
		const version = readVersion(image);
		if (version === null || readVersion(record.dynamodb?.OldImage) === version) {
			continue;
		}

		const quizId = stringValue(image, 'quizId', 'quizId');
		const questionIds = questionIdsValue(image);
		const organizationId = image?.organizationId?.S;
		const answers = await getAnswers(questionIds, organizationId);
		const payload = await encrypt({ quizId, version, answers });
		await enqueue({ quizId, version, payload });
	}
}

module.exports = { processRecords };
