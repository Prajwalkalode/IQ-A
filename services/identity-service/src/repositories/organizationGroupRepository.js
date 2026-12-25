const { randomUUID } = require('node:crypto');
const {
	DeleteCommand,
	GetCommand,
	PutCommand,
	QueryCommand,
	UpdateCommand,
} = require('@aws-sdk/lib-dynamodb');
const documentClient = require('./dynamoClient');
const { organizationGroupSchema } = require('../schemas/organizationGroupSchema');

function tableName() {
	const name = process.env.ORGANIZATION_GROUPS_TABLE;
	if (!name) {
		throw new Error('ORGANIZATION_GROUPS_TABLE is not configured');
	}
	return name;
}

function toGroup(item) {
	if (!item) return null;
	return {
		groupId: item.groupId,
		organizationId: item.organizationId,
		name: item.name,
		createdBy: item.createdBy,
		createdAt: item.createdAt,
		updatedAt: item.updatedAt,
		members: item.members ? [...item.members].sort() : [],
	};
}

async function create(input) {
	const group = organizationGroupSchema.parse({
		...input,
		groupId: randomUUID(),
	});
	const now = new Date().toISOString();
	const item = { ...group, createdAt: now, updatedAt: now };
	await documentClient.send(
		new PutCommand({
			TableName: tableName(),
			Item: item,
			ConditionExpression: 'attribute_not_exists(#organizationId)',
			ExpressionAttributeNames: { '#organizationId': 'organizationId' },
		}),
	);
	return toGroup(item);
}

async function findById(organizationId, groupId) {
	const result = await documentClient.send(
		new GetCommand({
			TableName: tableName(),
			Key: { organizationId, groupId },
			ConsistentRead: true,
		}),
	);
	return toGroup(result.Item);
}

async function listByOrganization(organizationId) {
	const groups = [];
	let ExclusiveStartKey;
	do {
		const result = await documentClient.send(
			new QueryCommand({
				TableName: tableName(),
				KeyConditionExpression: '#organizationId = :organizationId',
				ExpressionAttributeNames: { '#organizationId': 'organizationId' },
				ExpressionAttributeValues: { ':organizationId': organizationId },
				ConsistentRead: true,
				ExclusiveStartKey,
			}),
		);
		groups.push(...(result.Items || []));
		ExclusiveStartKey = result.LastEvaluatedKey;
	} while (ExclusiveStartKey);
	return groups
		.map(toGroup)
		.sort((left, right) => left.name.localeCompare(right.name) || left.groupId.localeCompare(right.groupId));
}

async function rename(organizationId, groupId, name) {
	try {
		const result = await documentClient.send(
			new UpdateCommand({
				TableName: tableName(),
				Key: { organizationId, groupId },
				UpdateExpression: 'SET #name = :name, #updatedAt = :updatedAt',
				ConditionExpression:
					'attribute_exists(#organizationId) AND #groupId = :groupId',
				ExpressionAttributeNames: {
					'#organizationId': 'organizationId',
					'#groupId': 'groupId',
					'#name': 'name',
					'#updatedAt': 'updatedAt',
				},
				ExpressionAttributeValues: {
					':groupId': groupId,
					':name': name,
					':updatedAt': new Date().toISOString(),
				},
				ReturnValues: 'ALL_NEW',
			}),
		);
		return toGroup(result.Attributes);
	} catch (error) {
		if (error.name === 'ConditionalCheckFailedException') return null;
		throw error;
	}
}

async function addMembers(organizationId, groupId, emails) {
	try {
		const result = await documentClient.send(
			new UpdateCommand({
				TableName: tableName(),
				Key: { organizationId, groupId },
				UpdateExpression: 'SET #updatedAt = :updatedAt ADD #members :members',
				ConditionExpression:
					'attribute_exists(#organizationId) AND #groupId = :groupId',
				ExpressionAttributeNames: {
					'#organizationId': 'organizationId',
					'#groupId': 'groupId',
					'#members': 'members',
					'#updatedAt': 'updatedAt',
				},
				ExpressionAttributeValues: {
					':groupId': groupId,
					':members': new Set(emails),
					':updatedAt': new Date().toISOString(),
				},
				ReturnValues: 'ALL_NEW',
			}),
		);
		return toGroup(result.Attributes);
	} catch (error) {
		if (error.name === 'ConditionalCheckFailedException') return null;
		throw error;
	}
}

async function removeMembers(organizationId, groupId, emails) {
	try {
		const result = await documentClient.send(
			new UpdateCommand({
				TableName: tableName(),
				Key: { organizationId, groupId },
				UpdateExpression: 'SET #updatedAt = :updatedAt DELETE #members :members',
				ConditionExpression:
					'attribute_exists(#organizationId) AND #groupId = :groupId',
				ExpressionAttributeNames: {
					'#organizationId': 'organizationId',
					'#groupId': 'groupId',
					'#members': 'members',
					'#updatedAt': 'updatedAt',
				},
				ExpressionAttributeValues: {
					':groupId': groupId,
					':members': new Set(emails),
					':updatedAt': new Date().toISOString(),
				},
				ReturnValues: 'ALL_NEW',
			}),
		);
		return toGroup(result.Attributes);
	} catch (error) {
		if (error.name === 'ConditionalCheckFailedException') return null;
		throw error;
	}
}

async function remove(organizationId, groupId) {
	try {
		const result = await documentClient.send(
			new DeleteCommand({
				TableName: tableName(),
				Key: { organizationId, groupId },
				ConditionExpression:
					'attribute_exists(#organizationId) AND #groupId = :groupId',
				ExpressionAttributeNames: {
					'#organizationId': 'organizationId',
					'#groupId': 'groupId',
				},
				ExpressionAttributeValues: { ':groupId': groupId },
				ReturnValues: 'ALL_OLD',
			}),
		);
		return toGroup(result.Attributes);
	} catch (error) {
		if (error.name === 'ConditionalCheckFailedException') return null;
		throw error;
	}
}

module.exports = {
	addMembers,
	create,
	findById,
	listByOrganization,
	remove,
	removeMembers,
	rename,
};
