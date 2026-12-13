const { randomUUID } = require('node:crypto');
const { GetCommand, PutCommand, QueryCommand, UpdateCommand } = require('@aws-sdk/lib-dynamodb');
const documentClient = require('./dynamoClient');
const { userSchema } = require('../schemas/userSchema');

function tableName() {
	const name = process.env.USERS_TABLE;
	if (!name) {
		throw new Error('USERS_TABLE is not configured');
	}
	return name;
}

function toUser(item) {
	if (!item) {
		return null;
	}
	const { userId, ...user } = item;
	return { ...user, _id: item._id || userId };
}

async function create(input) {
	const data = userSchema.parse(input);
	const now = new Date().toISOString();
	const id = randomUUID().replaceAll('-', '').slice(0, 24);
	const user = {
		_id: id,
		userId: id,
		__v: 0,
		...data,
		createdAt: now,
		updatedAt: now,
	};
	await documentClient.send(
		new PutCommand({
			TableName: tableName(),
			Item: user,
			ConditionExpression: 'attribute_not_exists(#email)',
			ExpressionAttributeNames: { '#email': 'email' },
		}),
	);
	return toUser(user);
}

async function findByEmail(email) {
	const result = await documentClient.send(
		new GetCommand({
			TableName: tableName(),
			Key: { email: email.toLowerCase() },
			ConsistentRead: true,
		}),
	);
	return toUser(result.Item);
}

async function updatePassword(email, passwordHash) {
	const now = new Date().toISOString();
	try {
	  const result = await documentClient.send(
	    new UpdateCommand({
	      TableName: tableName(),
	      Key: { email: email.toLowerCase() },
	      UpdateExpression: 'SET #passwordHash = :passwordHash, #updatedAt = :updatedAt',
	      ConditionExpression: 'attribute_exists(#email)',
	      ExpressionAttributeNames: {
	        '#email': 'email',
	        '#passwordHash': 'passwordHash',
	        '#updatedAt': 'updatedAt',
	      },
	      ExpressionAttributeValues: {
	        ':passwordHash': passwordHash,
	        ':updatedAt': now,
	      },
	      ReturnValues: 'ALL_NEW',
	    }),
	  );
	  return toUser(result.Attributes);
	} catch (error) {
	  if (error.name === 'ConditionalCheckFailedException') {
	    return null;
	  }
	  throw error;
	}
}

async function findStudentsByEmails(emails) {
	const users = await Promise.all(
		emails.map(async (email) => {
			const result = await documentClient.send(
				new GetCommand({
					TableName: tableName(),
					Key: { email: email.toLowerCase() },
					ConsistentRead: true,
				}),
			);
			return result.Item && result.Item.role === 'student'
				? { email: result.Item.email }
				: null;
		}),
	);
	return users.filter(Boolean);
}

async function listStudents() {
	const students = [];
	let ExclusiveStartKey;
	do {
		const result = await documentClient.send(
			new QueryCommand({
				TableName: tableName(),
				IndexName: 'role-email-index',
				KeyConditionExpression: '#role = :student',
				ProjectionExpression: '#email, #name, #role',
				ScanIndexForward: true,
				ExpressionAttributeNames: {
					'#email': 'email',
					'#name': 'name',
					'#role': 'role',
				},
				ExpressionAttributeValues: {
					':student': 'student',
				},
				ExclusiveStartKey,
			}),
		);
		students.push(...(result.Items || []));
		ExclusiveStartKey = result.LastEvaluatedKey;
	} while (ExclusiveStartKey);

	return students
		.map(({ email, name }) => ({ email, name }))
		.sort(
			(left, right) =>
				left.name.localeCompare(right.name) || left.email.localeCompare(right.email),
		);
}

module.exports = {
	create,
	findByEmail,
	findStudentsByEmails,
	listStudents,
	updatePassword,
};
