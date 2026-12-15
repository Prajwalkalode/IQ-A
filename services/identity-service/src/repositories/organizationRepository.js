const { randomUUID } = require('node:crypto');
const {
	DeleteCommand,
	GetCommand,
	PutCommand,
	ScanCommand,
	UpdateCommand,
} = require('@aws-sdk/lib-dynamodb');
const documentClient = require('./dynamoClient');
const {
	organizationCreateSchema,
	organizationUpdateSchema,
} = require('../schemas/organizationSchema');

const tableName = () => {
	const name = process.env.ORGANIZATIONS_TABLE;
	if (!name) {
		throw new Error('ORGANIZATIONS_TABLE is not configured');
	}
	return name;
};

function nowIso() {
	return new Date().toISOString();
}

async function create(input) {
	const data = organizationCreateSchema.parse(input);
	const now = nowIso();
	const organization = {
		_id: randomUUID().replaceAll('-', '').slice(0, 24),
		...data,
		createdAt: now,
		updatedAt: now,
	};
	try {
		await documentClient.send(
			new PutCommand({
				TableName: tableName(),
				Item: organization,
				ConditionExpression: 'attribute_not_exists(#organizationId)',
				ExpressionAttributeNames: { '#organizationId': 'organizationId' },
			}),
		);
		return organization;
	} catch (error) {
		if (error.name === 'ConditionalCheckFailedException') {
			return null;
		}
		throw error;
	}
}

async function findById(organizationId) {
	const result = await documentClient.send(
		new GetCommand({
			TableName: tableName(),
			Key: { organizationId: organizationId.toLowerCase() },
			ConsistentRead: true,
		}),
	);
	return result.Item || null;
}

async function list() {
	const organizations = [];
	let ExclusiveStartKey;
	do {
		const result = await documentClient.send(
			new ScanCommand({
				TableName: tableName(),
				ConsistentRead: true,
				ExclusiveStartKey,
				Select: 'ALL_ATTRIBUTES',
			}),
		);
		organizations.push(...(result.Items || []));
		ExclusiveStartKey = result.LastEvaluatedKey;
	} while (ExclusiveStartKey);
	return organizations.sort((left, right) =>
		String(right.createdAt || '').localeCompare(String(left.createdAt || '')),
	);
}

async function update(organizationId, input) {
	const updates = organizationUpdateSchema.parse(input);
	const names = {};
	const values = {};
	const sets = [];
	if (Object.hasOwn(updates, 'name')) {
		names['#name'] = 'name';
		values[':name'] = updates.name;
		sets.push('#name = :name');
	}
	if (Object.hasOwn(updates, 'status')) {
		names['#status'] = 'status';
		values[':status'] = updates.status;
		sets.push('#status = :status');
	}
	names['#updatedAt'] = 'updatedAt';
	values[':updatedAt'] = nowIso();
	sets.push('#updatedAt = :updatedAt');
	names['#organizationId'] = 'organizationId';

	try {
		const result = await documentClient.send(
			new UpdateCommand({
				TableName: tableName(),
				Key: { organizationId: organizationId.toLowerCase() },
				UpdateExpression: `SET ${sets.join(', ')}`,
				ConditionExpression: 'attribute_exists(#organizationId)',
				ExpressionAttributeNames: names,
				ExpressionAttributeValues: values,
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

async function remove(organizationId) {
	try {
		const result = await documentClient.send(
			new DeleteCommand({
				TableName: tableName(),
				Key: { organizationId: organizationId.toLowerCase() },
				ConditionExpression: 'attribute_exists(#organizationId)',
				ReturnValues: 'ALL_OLD',
				ExpressionAttributeNames: { '#organizationId': 'organizationId' },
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
	create,
	findById,
	list,
	remove,
	update,
};
