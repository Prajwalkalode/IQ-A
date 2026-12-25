const { randomUUID } = require('node:crypto');
const { GetCommand, TransactWriteCommand } = require('@aws-sdk/lib-dynamodb');
const documentClient = require('./dynamoClient');
const { organizationCreateSchema } = require('../schemas/organizationSchema');
const { userSchema } = require('../schemas/userSchema');

function requiredTableName(environmentVariable) {
	const name = process.env[environmentVariable];
	if (!name) {
		throw new Error(`${environmentVariable} is not configured`);
	}
	return name;
}

function conflictError(code) {
	const error = new Error('Organization signup conflicts with an existing record');
	error.code = code;
	return error;
}

function conditionalFailure(error, itemIndex) {
	return error.name === 'TransactionCanceledException' &&
		error.CancellationReasons?.[itemIndex]?.Code === 'ConditionalCheckFailed';
}

async function findConflictingRecord({ organizationId, email, emailDomain }) {
	const [existingUser, existingOrganization, existingDomain] = await Promise.all([
		documentClient.send(
			new GetCommand({
				TableName: requiredTableName('USERS_TABLE'),
				Key: { email },
				ConsistentRead: true,
			}),
		),
		documentClient.send(
			new GetCommand({
				TableName: requiredTableName('ORGANIZATIONS_TABLE'),
				Key: { organizationId },
				ConsistentRead: true,
			}),
		),
		documentClient.send(
			new GetCommand({
				TableName: requiredTableName('ORGANIZATIONS_TABLE'),
				Key: { organizationId: `__domain__${emailDomain}` },
				ConsistentRead: true,
			}),
		),
	]);
	if (existingUser.Item) {
		throw conflictError('ORGANIZATION_SIGNUP_EMAIL_TAKEN');
	}
	if (existingOrganization.Item || existingDomain.Item) {
		throw conflictError('ORGANIZATION_SIGNUP_CONFLICT');
	}
}

async function create(input) {
	const organization = organizationCreateSchema.parse({
		organizationId: input.organizationId,
		name: input.organizationName,
		emailDomain: input.emailDomain,
	});
	const user = userSchema.parse({
		email: input.email,
		passwordHash: input.passwordHash,
		name: input.adminName,
		role: 'org_admin',
		organizationId: organization.organizationId,
	});
	const now = new Date().toISOString();
	const organizationId = organization.organizationId;
	const domainReservationId = `__domain__${organization.emailDomain}`;
	const organizationItem = {
		_id: randomUUID().replaceAll('-', '').slice(0, 24),
		...organization,
		createdAt: now,
		updatedAt: now,
	};
	const userId = randomUUID().replaceAll('-', '').slice(0, 24);
	const userItem = {
		_id: userId,
		userId,
		__v: 0,
		...user,
		createdAt: now,
		updatedAt: now,
	};

	try {
		await documentClient.send(
			new TransactWriteCommand({
				TransactItems: [
					{
						Put: {
							TableName: requiredTableName('ORGANIZATIONS_TABLE'),
							Item: organizationItem,
							ConditionExpression: 'attribute_not_exists(#organizationId)',
							ExpressionAttributeNames: { '#organizationId': 'organizationId' },
						},
					},
					{
						Put: {
							TableName: requiredTableName('ORGANIZATIONS_TABLE'),
							Item: {
								organizationId: domainReservationId,
								recordType: 'email-domain',
								emailDomain: organization.emailDomain,
								ownerOrganizationId: organizationId,
							},
							ConditionExpression: 'attribute_not_exists(#organizationId)',
							ExpressionAttributeNames: { '#organizationId': 'organizationId' },
						},
					},
					{
						Put: {
							TableName: requiredTableName('USERS_TABLE'),
							Item: userItem,
							ConditionExpression: 'attribute_not_exists(#email)',
							ExpressionAttributeNames: { '#email': 'email' },
						},
					},
				],
			}),
		);
		return { organization: organizationItem, user: userItem };
	} catch (error) {
		if (error.name === 'ConditionalCheckFailedException') {
			throw conflictError('ORGANIZATION_SIGNUP_CONFLICT');
		}
		if (conditionalFailure(error, 2)) {
			throw conflictError('ORGANIZATION_SIGNUP_EMAIL_TAKEN');
		}
		if (conditionalFailure(error, 0) || conditionalFailure(error, 1)) {
			throw conflictError('ORGANIZATION_SIGNUP_CONFLICT');
		}
		if (error.name === 'TransactionCanceledException') {
			await findConflictingRecord({
				organizationId,
				email: user.email,
				emailDomain: organization.emailDomain,
			});
		}
		throw error;
	}
}

module.exports = { create };
