const {
	DeleteCommand,
	GetCommand,
	PutCommand,
	UpdateCommand,
} = require('@aws-sdk/lib-dynamodb');
const documentClient = require('./dynamoClient');

function tableName() {
	const name = process.env.REFRESH_TOKENS_TABLE;
	if (!name) {
		throw new Error('REFRESH_TOKENS_TABLE is not configured');
	}
	return name;
}

async function create(session) {
	await documentClient.send(
		new PutCommand({
			TableName: tableName(),
			Item: session,
			ConditionExpression: 'attribute_not_exists(#sessionId)',
			ExpressionAttributeNames: { '#sessionId': 'sessionId' },
		}),
	);
}

async function findBySessionId(sessionId) {
	const result = await documentClient.send(
		new GetCommand({
			TableName: tableName(),
			Key: { sessionId },
			ConsistentRead: true,
		}),
	);
	return result.Item || null;
}

async function rotate({ sessionId, currentTokenHash, nextTokenHash, now, updatedAt }) {
	await documentClient.send(
		new UpdateCommand({
			TableName: tableName(),
			Key: { sessionId },
			UpdateExpression: 'SET #tokenHash = :nextTokenHash, #updatedAt = :updatedAt',
			ConditionExpression: '#tokenHash = :currentTokenHash AND #expiresAt > :now',
			ExpressionAttributeNames: {
				'#tokenHash': 'tokenHash',
				'#updatedAt': 'updatedAt',
				'#expiresAt': 'expiresAt',
			},
			ExpressionAttributeValues: {
				':nextTokenHash': nextTokenHash,
				':currentTokenHash': currentTokenHash,
				':updatedAt': updatedAt,
				':now': now,
			},
		}),
	);
}

async function revoke({ sessionId, tokenHash }) {
	await documentClient.send(
		new DeleteCommand({
			TableName: tableName(),
			Key: { sessionId },
			ConditionExpression: '#tokenHash = :tokenHash',
			ExpressionAttributeNames: { '#tokenHash': 'tokenHash' },
			ExpressionAttributeValues: { ':tokenHash': tokenHash },
		}),
	);
}

module.exports = {
	create,
	findBySessionId,
	rotate,
	revoke,
};
