const { randomUUID } = require('node:crypto');
const {
	DeleteCommand,
	GetCommand,
	PutCommand,
	QueryCommand,
	UpdateCommand,
} = require('@aws-sdk/lib-dynamodb');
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
		mustChangePassword: data.mustChangePassword ?? false,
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

async function updatePassword(email, passwordHash, mustChangePassword) {
	const now = new Date().toISOString();
	const expressionValues = {
		':passwordHash': passwordHash,
		':updatedAt': now,
	};
	const expressionNames = {
		'#email': 'email',
		'#passwordHash': 'passwordHash',
		'#updatedAt': 'updatedAt',
	};
	let updateExpression =
		'SET #passwordHash = :passwordHash, #updatedAt = :updatedAt';
	if (typeof mustChangePassword === 'boolean') {
		expressionNames['#mustChangePassword'] = 'mustChangePassword';
		expressionValues[':mustChangePassword'] = mustChangePassword;
		updateExpression += ', #mustChangePassword = :mustChangePassword';
	}
	try {
	  const result = await documentClient.send(
	    new UpdateCommand({
	      TableName: tableName(),
	      Key: { email: email.toLowerCase() },
	      UpdateExpression: updateExpression,
	      ConditionExpression: 'attribute_exists(#email)',
	      ExpressionAttributeNames: expressionNames,
	      ExpressionAttributeValues: expressionValues,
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

async function updateAccount(email, updates) {
	const names = {};
	const values = {};
	const sets = [];
	if (Object.hasOwn(updates, 'name')) {
		names['#name'] = 'name';
		values[':name'] = updates.name;
		sets.push('#name = :name');
	}
	if (Object.hasOwn(updates, 'organizationId')) {
		names['#organizationId'] = 'organizationId';
		values[':organizationId'] = updates.organizationId;
		sets.push('#organizationId = :organizationId');
	}
	if (Object.hasOwn(updates, 'gender')) {
		names['#gender'] = 'gender';
		values[':gender'] = updates.gender;
		sets.push('#gender = :gender');
	}
	if (Object.hasOwn(updates, 'mustChangePassword')) {
		names['#mustChangePassword'] = 'mustChangePassword';
		values[':mustChangePassword'] = updates.mustChangePassword;
		sets.push('#mustChangePassword = :mustChangePassword');
	}
	names['#email'] = 'email';
	names['#updatedAt'] = 'updatedAt';
	values[':updatedAt'] = new Date().toISOString();
	sets.push('#updatedAt = :updatedAt');
	try {
		const result = await documentClient.send(
			new UpdateCommand({
				TableName: tableName(),
				Key: { email: email.toLowerCase() },
				UpdateExpression: `SET ${sets.join(', ')}`,
				ConditionExpression: 'attribute_exists(#email)',
				ExpressionAttributeNames: names,
				ExpressionAttributeValues: values,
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

async function remove(email) {
	try {
		const result = await documentClient.send(
			new DeleteCommand({
				TableName: tableName(),
				Key: { email: email.toLowerCase() },
				ConditionExpression: 'attribute_exists(#email)',
				ReturnValues: 'ALL_OLD',
				ExpressionAttributeNames: { '#email': 'email' },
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

async function listByRole(role) {
	const users = [];
	let ExclusiveStartKey;
	do {
		const result = await documentClient.send(
			new QueryCommand({
				TableName: tableName(),
				IndexName: 'role-email-index',
				KeyConditionExpression: '#role = :role',
				ExpressionAttributeValues: {
					':role': role,
				},
				ProjectionExpression: '#email, #name, #role, #organizationId, #gender',
				ExpressionAttributeNames: {
					'#role': 'role',
					'#email': 'email',
					'#name': 'name',
					'#organizationId': 'organizationId',
					'#gender': 'gender',
				},
				ExclusiveStartKey,
			}),
		);
		users.push(...(result.Items || []));
		ExclusiveStartKey = result.LastEvaluatedKey;
	} while (ExclusiveStartKey);
	return users;
}

async function listOrganizationAccounts(
	organizationId,
	role,
	allowedRoles = ['org_manager', 'teacher', 'student'],
) {
	const roles = role ? [role] : allowedRoles;
	const users = (await Promise.all(roles.map(listByRole))).flat();
	return users
		.filter((user) => user.organizationId === organizationId)
		.map(({ email, name, role: accountRole, gender, organizationId: userOrganizationId }) => ({
			email,
			name,
			role: accountRole,
			...(gender ? { gender } : {}),
			organizationId: userOrganizationId,
		}))
		.sort((left, right) => left.name.localeCompare(right.name) || left.email.localeCompare(right.email));
}

async function updateOrganizationAccount(email, organizationId, role, updates) {
	const names = {
		'#email': 'email',
		'#organizationId': 'organizationId',
		'#role': 'role',
		'#updatedAt': 'updatedAt',
	};
	const values = {
		':organizationId': organizationId,
		':role': role,
		':updatedAt': new Date().toISOString(),
	};
	const sets = ['#updatedAt = :updatedAt'];
	for (const [field, value] of Object.entries(updates)) {
		const name = `#${field}`;
		const valueKey = `:${field}`;
		names[name] = field;
		values[valueKey] = value;
		sets.push(`${name} = ${valueKey}`);
	}
	try {
		const result = await documentClient.send(
			new UpdateCommand({
				TableName: tableName(),
				Key: { email: email.toLowerCase() },
				UpdateExpression: `SET ${sets.join(', ')}`,
				ConditionExpression:
					'attribute_exists(#email) AND #organizationId = :organizationId AND #role = :role',
				ExpressionAttributeNames: names,
				ExpressionAttributeValues: values,
				ReturnValues: 'ALL_NEW',
			}),
		);
		return toUser(result.Attributes);
	} catch (error) {
		if (error.name === 'ConditionalCheckFailedException') return null;
		throw error;
	}
}

async function removeOrganizationAccount(email, organizationId, role) {
	try {
		const result = await documentClient.send(
			new DeleteCommand({
				TableName: tableName(),
				Key: { email: email.toLowerCase() },
				ConditionExpression:
					'attribute_exists(#email) AND #organizationId = :organizationId AND #role = :role',
				ExpressionAttributeNames: {
					'#email': 'email',
					'#organizationId': 'organizationId',
					'#role': 'role',
				},
				ExpressionAttributeValues: {
					':organizationId': organizationId,
					':role': role,
				},
				ReturnValues: 'ALL_OLD',
			}),
		);
		return toUser(result.Attributes);
	} catch (error) {
		if (error.name === 'ConditionalCheckFailedException') return null;
		throw error;
	}
}

async function findStudentsByEmails(emails, organizationId) {
	const users = await Promise.all(
		emails.map(async (email) => {
			const result = await documentClient.send(
				new GetCommand({
					TableName: tableName(),
					Key: { email: email.toLowerCase() },
					ConsistentRead: true,
				}),
			);
			return (
				result.Item &&
				result.Item.role === 'student' &&
				result.Item.organizationId === organizationId
			)
				? { email: result.Item.email }
				: null;
		}),
	);
	return users.filter(Boolean);
}

async function listStudents(organizationId) {
	const students = [];
	let ExclusiveStartKey;
	do {
		const result = await documentClient.send(
			new QueryCommand({
				TableName: tableName(),
				IndexName: 'role-email-index',
				KeyConditionExpression: '#role = :student',
				ProjectionExpression: '#email, #name, #role, #organizationId',
				ScanIndexForward: true,
				ExpressionAttributeNames: {
					'#email': 'email',
					'#name': 'name',
					'#role': 'role',
					'#organizationId': 'organizationId',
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
		.filter((student) =>
			organizationId === undefined
				? true
				: organizationId === null
					? !student.organizationId
					: student.organizationId === organizationId,
		)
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
	listOrganizationAccounts,
	updatePassword,
	updateAccount,
	updateOrganizationAccount,
	remove,
	removeOrganizationAccount,
	listByRole,
};
