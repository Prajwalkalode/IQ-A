const { randomUUID } = require('node:crypto');
const {
	GetCommand,
	QueryCommand,
	ScanCommand,
	TransactWriteCommand,
	UpdateCommand,
} = require('@aws-sdk/lib-dynamodb');
const documentClient = require('./dynamoClient');
const { quizSessionSchema } = require('../schemas/quizSchemas');

const TABLE_NAME = () => {
	const tableName = process.env.QUIZ_SESSIONS_TABLE;
	if (!tableName) {
		throw new Error('QUIZ_SESSIONS_TABLE is not configured');
	}
	return tableName;
};

const ANSWER_KEY_TABLE_NAME = () => {
	const tableName = process.env.QUIZ_ANSWER_KEYS_TABLE;
	if (!tableName) {
		throw new Error('QUIZ_ANSWER_KEYS_TABLE is not configured');
	}
	return tableName;
};

function toSession(item) {
	return item || null;
}

function isConditionalTransactionFailure(error) {
	return (
		error.name === 'TransactionCanceledException' &&
		Array.isArray(error.CancellationReasons) &&
		error.CancellationReasons.some((reason) => reason.Code === 'ConditionalCheckFailed')
	);
}

function duplicateQuizError(cause) {
	const error = new Error('Quiz or answer-key version already exists', { cause });
	error.name = 'ConditionalCheckFailedException';
	return error;
}

async function findByQuizId(quizId) {
	const result = await documentClient.send(
		new GetCommand({
			TableName: TABLE_NAME(),
			Key: { quizId },
			ConsistentRead: true,
		}),
	);
	return toSession(result.Item);
}

async function createWithAnswerKey(input, payload) {
	const data = quizSessionSchema.parse(input);
	const now = new Date().toISOString();
	const session = {
		_id: randomUUID().replaceAll('-', '').slice(0, 24),
		__v: 0,
		...data,
		questionSnapshotVersion: 0,
		questionSnapshotsSyncedVersion: 0,
		answerKeyVersion: 1,
		isActive: true,
		createdAt: now,
		updatedAt: now,
	};
	try {
		await documentClient.send(
			new TransactWriteCommand({
				TransactItems: [
					{
						Put: {
							TableName: TABLE_NAME(),
							Item: session,
							ConditionExpression: 'attribute_not_exists(#quizId)',
							ExpressionAttributeNames: { '#quizId': 'quizId' },
						},
					},
					{
						Put: {
							TableName: ANSWER_KEY_TABLE_NAME(),
							Item: {
								quizId: session.quizId,
								version: session.answerKeyVersion,
								payload,
								status: 'pending',
								createdAt: now,
							},
							ConditionExpression: 'attribute_not_exists(#version)',
							ExpressionAttributeNames: { '#version': 'version' },
						},
					},
				],
			}),
		);
	} catch (error) {
		if (isConditionalTransactionFailure(error)) {
			throw duplicateQuizError(error);
		}
		throw error;
	}
	return session;
}

async function scanAll() {
	const sessions = [];
	let ExclusiveStartKey;
	do {
		const result = await documentClient.send(
			new ScanCommand({
				TableName: TABLE_NAME(),
				ConsistentRead: true,
				ExclusiveStartKey,
			}),
		);
		sessions.push(...(result.Items || []));
		ExclusiveStartKey = result.LastEvaluatedKey;
	} while (ExclusiveStartKey);
	return sessions.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

async function listByCreator(createdBy) {
	const sessions = [];
	let ExclusiveStartKey;
	do {
		const result = await documentClient.send(
			new QueryCommand({
				TableName: TABLE_NAME(),
				IndexName: 'createdBy-createdAt-index',
				KeyConditionExpression: '#createdBy = :createdBy',
				ExpressionAttributeNames: {
					'#createdBy': 'createdBy',
				},
				ExpressionAttributeValues: {
					':createdBy': createdBy,
				},
				ScanIndexForward: false,
				ExclusiveStartKey,
			}),
		);
		sessions.push(...(result.Items || []));
		ExclusiveStartKey = result.LastEvaluatedKey;
	} while (ExclusiveStartKey);
	return sessions;
}

async function listByOrganization(organizationId) {
	return (await scanAll()).filter(
		(session) => session.organizationId === organizationId,
	);
}

async function updateWithAnswerKey(session, updates, payload) {
	const now = new Date().toISOString();
	const answerKeyVersion = (session.answerKeyVersion || 0) + 1;
	const updateEntries = Object.entries({
		...updates,
		answerKeyVersion,
		updatedAt: now,
	});
	const ExpressionAttributeNames = {};
	const ExpressionAttributeValues = {};
	const UpdateExpression = `SET ${updateEntries
		.map(([key], index) => {
			ExpressionAttributeNames[`#field${index}`] = key;
			ExpressionAttributeValues[`:value${index}`] = updateEntries[index][1];
			return `#field${index} = :value${index}`;
		})
		.join(', ')}, #version = #version + :one`;
	ExpressionAttributeNames['#quizId'] = 'quizId';
	ExpressionAttributeNames['#version'] = '__v';
	ExpressionAttributeValues[':one'] = 1;
	const expectedVersion = session.__v || 0;
	const ConditionExpression =
		'attribute_exists(#quizId) AND (#version = :expectedVersion OR (attribute_not_exists(#version) AND :expectedVersion = :zero))';
	ExpressionAttributeValues[':expectedVersion'] = expectedVersion;
	ExpressionAttributeValues[':zero'] = 0;

	try {
		await documentClient.send(
			new TransactWriteCommand({
				TransactItems: [
					{
						Update: {
							TableName: TABLE_NAME(),
							Key: { quizId: session.quizId },
							UpdateExpression,
							ConditionExpression,
							ExpressionAttributeNames,
							ExpressionAttributeValues,
						},
					},
					{
						Put: {
							TableName: ANSWER_KEY_TABLE_NAME(),
							Item: {
								quizId: session.quizId,
								version: answerKeyVersion,
								payload,
								status: 'pending',
								createdAt: now,
							},
							ConditionExpression: 'attribute_not_exists(#version)',
							ExpressionAttributeNames: { '#version': 'version' },
						},
					},
				],
			}),
		);
		return {
			...session,
			...updates,
			answerKeyVersion,
			updatedAt: now,
			__v: expectedVersion + 1,
		};
	} catch (error) {
		if (isConditionalTransactionFailure(error)) {
			return null;
		}
		throw error;
	}
}

async function markQuestionSnapshotSynced(quizId, version) {
	const now = new Date().toISOString();
	try {
		const result = await documentClient.send(
			new UpdateCommand({
				TableName: TABLE_NAME(),
				Key: { quizId },
				UpdateExpression:
					'SET #syncedVersion = :version, #updatedAt = :updatedAt, #version = #version + :one',
				ConditionExpression:
					'attribute_exists(#quizId) AND #snapshotVersion = :version',
				ExpressionAttributeNames: {
					'#quizId': 'quizId',
					'#snapshotVersion': 'questionSnapshotVersion',
					'#syncedVersion': 'questionSnapshotsSyncedVersion',
					'#updatedAt': 'updatedAt',
					'#version': '__v',
				},
				ExpressionAttributeValues: {
					':version': version,
					':updatedAt': now,
					':one': 1,
				},
				ReturnValues: 'ALL_NEW',
			}),
		);
		return result.Attributes || null;
	} catch (error) {
		if (error.name === 'ConditionalCheckFailedException') {
			return null;
		}
		throw error;
	}
}

module.exports = {
	createWithAnswerKey,
	findByQuizId,
	listAll: scanAll,
	listByCreator,
	listByOrganization,
	markQuestionSnapshotSynced,
	updateWithAnswerKey,
};
