const { UpdateCommand } = require('@aws-sdk/lib-dynamodb');
const documentClient = require('./dynamoClient');

function tableName() {
	const name = process.env.QUIZ_ANSWER_KEYS_TABLE;
	if (!name) {
		throw new Error('QUIZ_ANSWER_KEYS_TABLE is not configured');
	}
	return name;
}

async function markUploaded(quizId, version) {
	const now = new Date().toISOString();
	const result = await documentClient.send(
		new UpdateCommand({
			TableName: tableName(),
			Key: { quizId, version },
			UpdateExpression: 'SET #status = :status, #uploadedAt = :uploadedAt',
			ConditionExpression:
				'attribute_exists(#quizId) AND attribute_exists(#version)',
			ExpressionAttributeNames: {
				'#quizId': 'quizId',
				'#version': 'version',
				'#status': 'status',
				'#uploadedAt': 'uploadedAt',
			},
			ExpressionAttributeValues: {
				':status': 'uploaded',
				':uploadedAt': now,
			},
			ReturnValues: 'ALL_NEW',
		}),
	);
	return result.Attributes || null;
}

module.exports = { markUploaded };
