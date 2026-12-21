const { randomUUID } = require('node:crypto');
const {
	GetCommand,
	PutCommand,
	QueryCommand,
	UpdateCommand,
} = require('@aws-sdk/lib-dynamodb');
const documentClient = require('./dynamoClient');
const { quizAssignmentSchema } = require('../schemas/quizSchemas');

const TABLE_NAME = () => {
	const tableName = process.env.QUIZ_ASSIGNMENTS_TABLE;
	if (!tableName) {
		throw new Error('QUIZ_ASSIGNMENTS_TABLE is not configured');
	}
	return tableName;
};

async function findByQuizAndStudent(quizId, studentEmail) {
	const result = await documentClient.send(
		new GetCommand({
			TableName: TABLE_NAME(),
			Key: { quizId, studentEmail },
			ConsistentRead: true,
		}),
	);
	return result.Item || null;
}

async function create(input) {
	const data = quizAssignmentSchema.parse(input);
	const now = new Date().toISOString();
	const assignment = {
		_id: randomUUID().replaceAll('-', '').slice(0, 24),
		__v: 0,
		...data,
		createdAt: now,
		updatedAt: now,
	};
	if (data.startedAt) {
		assignment.startedAt = data.startedAt.toISOString();
	}
	if (data.completedAt) {
		assignment.completedAt = data.completedAt.toISOString();
	}
	await documentClient.send(
		new PutCommand({
			TableName: TABLE_NAME(),
			Item: assignment,
			ConditionExpression: 'attribute_not_exists(#quizId)',
			ExpressionAttributeNames: { '#quizId': 'quizId' },
		}),
	);
	return assignment;
}

async function listByQuiz(quizId) {
	const assignments = [];
	let ExclusiveStartKey;
	do {
		const result = await documentClient.send(
			new QueryCommand({
				TableName: TABLE_NAME(),
				KeyConditionExpression: '#quizId = :quizId',
				ExpressionAttributeNames: { '#quizId': 'quizId' },
				ExpressionAttributeValues: { ':quizId': quizId },
				ConsistentRead: true,
				ExclusiveStartKey,
			}),
		);
		assignments.push(...(result.Items || []));
		ExclusiveStartKey = result.LastEvaluatedKey;
	} while (ExclusiveStartKey);
	return assignments;
}

async function listByStudent(studentEmail) {
	const assignments = [];
	let ExclusiveStartKey;
	do {
		const result = await documentClient.send(
			new QueryCommand({
				TableName: TABLE_NAME(),
				IndexName: 'studentEmail-createdAt-index',
				KeyConditionExpression: '#studentEmail = :studentEmail',
				ExpressionAttributeNames: { '#studentEmail': 'studentEmail' },
				ExpressionAttributeValues: { ':studentEmail': studentEmail },
				ScanIndexForward: false,
				ExclusiveStartKey,
			}),
		);
		assignments.push(...(result.Items || []));
		ExclusiveStartKey = result.LastEvaluatedKey;
	} while (ExclusiveStartKey);
	return assignments;
}

async function markStarted(quizId, studentEmail) {
	const now = new Date().toISOString();
	const result = await documentClient.send(
		new UpdateCommand({
			TableName: TABLE_NAME(),
			Key: { quizId, studentEmail },
			UpdateExpression:
				'SET #startedAt = if_not_exists(#startedAt, :startedAt), #updatedAt = :updatedAt, #version = #version + :one',
			ConditionExpression: 'attribute_exists(#quizId) AND attribute_exists(#studentEmail)',
			ExpressionAttributeNames: {
				'#quizId': 'quizId',
				'#studentEmail': 'studentEmail',
				'#startedAt': 'startedAt',
				'#updatedAt': 'updatedAt',
				'#version': '__v',
			},
			ExpressionAttributeValues: {
				':startedAt': now,
				':updatedAt': now,
				':one': 1,
			},
			ReturnValues: 'ALL_NEW',
		}),
	);
	return result.Attributes || null;
}

async function updateQuestions(quizId, studentEmail, questions, questionSnapshotVersion) {
	const now = new Date().toISOString();
	try {
		const result = await documentClient.send(
			new UpdateCommand({
				TableName: TABLE_NAME(),
				Key: { quizId, studentEmail },
				UpdateExpression:
					'SET #questions = :questions, #snapshotVersion = :snapshotVersion, #updatedAt = :updatedAt, #version = #version + :one',
				ConditionExpression:
					'attribute_exists(#quizId) AND attribute_exists(#studentEmail) AND (attribute_not_exists(#snapshotVersion) OR #snapshotVersion < :snapshotVersion)',
				ExpressionAttributeNames: {
					'#quizId': 'quizId',
					'#studentEmail': 'studentEmail',
					'#questions': 'questions',
					'#snapshotVersion': 'questionSnapshotVersion',
					'#updatedAt': 'updatedAt',
					'#version': '__v',
				},
				ExpressionAttributeValues: {
					':questions': questions,
					':snapshotVersion': questionSnapshotVersion,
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

async function complete(quizId, studentEmail, organizationId) {
	const now = new Date().toISOString();
	const ExpressionAttributeNames = {
		'#status': 'status',
		'#completedAt': 'completedAt',
		'#updatedAt': 'updatedAt',
		'#version': '__v',
		'#organizationId': 'organizationId',
	};
	const ExpressionAttributeValues = {
		':completed': 'completed',
		':assigned': 'assigned',
		':completedAt': now,
		':updatedAt': now,
		':one': 1,
	};
	const organizationCondition = organizationId
		? '#organizationId = :organizationId'
		: 'attribute_not_exists(#organizationId)';
	if (organizationId) {
		ExpressionAttributeValues[':organizationId'] = organizationId;
	}
	try {
		const result = await documentClient.send(
			new UpdateCommand({
				TableName: TABLE_NAME(),
				Key: { quizId, studentEmail },
				UpdateExpression:
					'SET #status = :completed, #completedAt = :completedAt, #updatedAt = :updatedAt, #version = #version + :one',
				ConditionExpression: `#status = :assigned AND ${organizationCondition}`,
				ExpressionAttributeNames,
				ExpressionAttributeValues,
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

async function existsByQuiz(quizId) {
	const result = await documentClient.send(
		new QueryCommand({
			TableName: TABLE_NAME(),
			KeyConditionExpression: '#quizId = :quizId',
			ExpressionAttributeNames: {
				'#quizId': 'quizId',
			},
			ExpressionAttributeValues: {
				':quizId': quizId,
			},
			Limit: 1,
			Select: 'COUNT',
			ConsistentRead: true,
		}),
	);
	return result.Count > 0;
}

module.exports = {
	complete,
	create,
	existsByQuiz,
	findByQuizAndStudent,
	listByQuiz,
	listByStudent,
	markStarted,
	updateQuestions,
};
