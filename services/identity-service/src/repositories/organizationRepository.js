const { randomUUID } = require('node:crypto');
const {
	GetCommand,
	ScanCommand,
	TransactWriteCommand,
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

const domainReservationKey = (emailDomain) => `__domain__${emailDomain}`;

function nowIso() {
	return new Date().toISOString();
}

function domainError(message, code) {
	const error = new Error(message);
	error.code = code;
	return error;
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
			new TransactWriteCommand({
				TransactItems: [
					{
						Put: {
							TableName: tableName(),
							Item: organization,
							ConditionExpression: 'attribute_not_exists(#organizationId)',
							ExpressionAttributeNames: { '#organizationId': 'organizationId' },
						},
					},
					{
						Put: {
							TableName: tableName(),
							Item: {
								organizationId: domainReservationKey(data.emailDomain),
								recordType: 'email-domain',
								emailDomain: data.emailDomain,
								ownerOrganizationId: data.organizationId,
							},
							ConditionExpression: 'attribute_not_exists(#organizationId)',
							ExpressionAttributeNames: { '#organizationId': 'organizationId' },
						},
					},
				],
			}),
		);
		return organization;
	} catch (error) {
		if (
			error.name === 'TransactionCanceledException' &&
			error.CancellationReasons?.some(
				(reason) => reason.Code === 'ConditionalCheckFailed',
			)
		) {
			return null;
		}
		throw error;
	}
}

async function findByDomain(emailDomain) {
	const result = await documentClient.send(
		new GetCommand({
			TableName: tableName(),
			Key: { organizationId: domainReservationKey(emailDomain) },
			ConsistentRead: true,
		}),
	);
	return result.Item?.ownerOrganizationId || null;
}

async function findById(organizationId) {
	const result = await documentClient.send(
		new GetCommand({
			TableName: tableName(),
			Key: { organizationId: organizationId.toLowerCase() },
			ConsistentRead: true,
		}),
	);
	return result.Item?.recordType === 'email-domain' ? null : result.Item || null;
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
		organizations.push(
			...(result.Items || []).filter((item) => item.recordType !== 'email-domain'),
		);
		ExclusiveStartKey = result.LastEvaluatedKey;
	} while (ExclusiveStartKey);
	return organizations.sort((left, right) =>
		String(right.createdAt || '').localeCompare(String(left.createdAt || '')),
	);
}

async function update(organizationId, input) {
	const updates = organizationUpdateSchema.parse(input);
	const existing = await findById(organizationId);
	if (!existing) return null;

	const requestedDomain = updates.emailDomain;
	if (requestedDomain && existing.emailDomain && requestedDomain !== existing.emailDomain) {
		throw domainError(
			'Organization email domain cannot be changed after it has been set',
			'ORGANIZATION_DOMAIN_LOCKED',
		);
	}
	delete updates.emailDomain;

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

	if (requestedDomain && !existing.emailDomain) {
		names['#emailDomain'] = 'emailDomain';
		values[':emailDomain'] = requestedDomain;
		try {
			await documentClient.send(
				new TransactWriteCommand({
					TransactItems: [
						{
							Update: {
								TableName: tableName(),
								Key: { organizationId: organizationId.toLowerCase() },
								UpdateExpression: `SET ${sets.join(', ')}, #emailDomain = :emailDomain`,
								ConditionExpression:
									'attribute_exists(#organizationId) AND attribute_not_exists(#emailDomain)',
								ExpressionAttributeNames: names,
								ExpressionAttributeValues: values,
							},
						},
						{
							Put: {
								TableName: tableName(),
								Item: {
									organizationId: domainReservationKey(requestedDomain),
									recordType: 'email-domain',
									emailDomain: requestedDomain,
									ownerOrganizationId: organizationId.toLowerCase(),
								},
								ConditionExpression: 'attribute_not_exists(#organizationId)',
								ExpressionAttributeNames: { '#organizationId': 'organizationId' },
							},
						},
					],
				}),
			);
			return {
				...existing,
				...updates,
				emailDomain: requestedDomain,
				updatedAt: values[':updatedAt'],
			};
		} catch (error) {
			const reasons = error.CancellationReasons || [];
			if (error.name === 'TransactionCanceledException') {
				if (reasons[1]?.Code === 'ConditionalCheckFailed') {
					throw domainError(
						'Email domain is already assigned to another organization',
						'ORGANIZATION_DOMAIN_TAKEN',
					);
				}
				if (reasons[0]?.Code === 'ConditionalCheckFailed') return null;
			}
			throw error;
		}
	}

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
	const existing = await findById(organizationId);
	if (!existing) return null;
	try {
		await documentClient.send(
			new TransactWriteCommand({
				TransactItems: [
					{
						Delete: {
							TableName: tableName(),
							Key: { organizationId: organizationId.toLowerCase() },
							ConditionExpression: 'attribute_exists(#organizationId)',
							ExpressionAttributeNames: { '#organizationId': 'organizationId' },
						},
					},
					...(existing.emailDomain
						? [{
							Delete: {
								TableName: tableName(),
								Key: {
									organizationId: domainReservationKey(existing.emailDomain),
								},
							},
						}]
						: []),
				],
			}),
		);
		return existing;
	} catch (error) {
		if (
			error.name === 'ConditionalCheckFailedException' ||
			(error.name === 'TransactionCanceledException' &&
				error.CancellationReasons?.some(
					(reason) => reason.Code === 'ConditionalCheckFailed',
				))
		) {
			return null;
		}
		throw error;
	}
}

module.exports = {
	create,
	findByDomain,
	findById,
	list,
	remove,
	update,
};
