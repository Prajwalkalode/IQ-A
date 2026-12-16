const assert = require('node:assert/strict');
const { after, beforeEach, describe, it } = require('node:test');
const {
	DynamoDBDocumentClient,
	GetCommand,
	PutCommand,
	QueryCommand,
	UpdateCommand,
	ScanCommand,
	TransactWriteCommand,
} = require('@aws-sdk/lib-dynamodb');
const { mockClient } = require('aws-sdk-client-mock');

process.env.AWS_REGION = 'ap-south-1';
process.env.USERS_TABLE = 'users-test';
process.env.ORGANIZATIONS_TABLE = 'organizations-test';

const documentClientMock = mockClient(DynamoDBDocumentClient);
const userRepository = require('../src/repositories/userRepository');
const organizationRepository = require('../src/repositories/organizationRepository');

beforeEach(() => {
	documentClientMock.reset();
});

after(() => {
	documentClientMock.restore();
});

describe('organization repository', () => {
	it('conditionally creates, lists, updates, and deletes organizations', async () => {
		documentClientMock.on(TransactWriteCommand).resolves({});
		const created = await organizationRepository.create({
			organizationId: 'org-one',
			name: 'Organization One',
			emailDomain: 'NIMS.com',
		});
		assert.equal(created.organizationId, 'org-one');
		assert.equal(created.emailDomain, 'nims.com');
		assert.equal(created.status, 'active');
		const createInput = documentClientMock.commandCalls(TransactWriteCommand)[0].args[0].input;
		assert.equal(
			createInput.TransactItems.length,
			2,
		);
		assert.equal(
			createInput.TransactItems[1].Put.Item.organizationId,
			'__domain__nims.com',
		);

		documentClientMock.on(ScanCommand).resolves({
			Items: [
				created,
				{
					organizationId: '__domain__nims.com',
					recordType: 'email-domain',
					emailDomain: 'nims.com',
				},
			],
		});
		const listed = await organizationRepository.list();
		assert.deepEqual(listed, [created]);

		documentClientMock.on(GetCommand).resolves({ Item: created });
		documentClientMock.on(UpdateCommand).resolves({
			Attributes: { ...created, name: 'Updated Organization', status: 'inactive' },
		});
		const updated = await organizationRepository.update('org-one', {
			name: 'Updated Organization',
			status: 'inactive',
		});
		assert.equal(updated.name, 'Updated Organization');
		assert.equal(updated.status, 'inactive');
		await assert.rejects(
			organizationRepository.update('org-one', { emailDomain: 'other.com' }),
			{ code: 'ORGANIZATION_DOMAIN_LOCKED' },
		);

		documentClientMock.on(TransactWriteCommand).resolves({});
		const removed = await organizationRepository.remove('org-one');
		assert.equal(removed.organizationId, 'org-one');
	});
});

describe('user repository', () => {
	it('conditionally creates normalized users with ISO timestamps', async () => {
		documentClientMock.on(PutCommand).resolves({});

		const user = await userRepository.create({
			email: 'Teacher@Example.com',
			passwordHash: 'hashed-password',
			name: 'Teacher',
			role: 'teacher',
			gender: 'female',
		});
		const input = documentClientMock.commandCalls(PutCommand)[0].args[0].input;

		assert.equal(user.email, 'teacher@example.com');
		assert.equal(user.name, 'Teacher');
		assert.equal(user.role, 'teacher');
		assert.equal(user.gender, 'female');
		assert.equal(input.Item.gender, 'female');
		assert.equal(typeof user.createdAt, 'string');
		assert.equal(user.createdAt, user.updatedAt);
		assert.equal(input.TableName, 'users-test');
		assert.equal(input.ConditionExpression, 'attribute_not_exists(#email)');
		assert.deepEqual(input.ExpressionAttributeNames, { '#email': 'email' });
	});

	it('stores organization role and organization scope', async () => {
		documentClientMock.on(PutCommand).resolves({});
		const user = await userRepository.create({
			email: 'org-admin@example.com',
			passwordHash: 'hashed-password',
			name: 'Organization Admin',
			role: 'org_admin',
			organizationId: 'org-one',
		});
		const input = documentClientMock.commandCalls(PutCommand)[0].args[0].input;
		assert.equal(user.role, 'org_admin');
		assert.equal(user.organizationId, 'org-one');
		assert.equal(input.Item.organizationId, 'org-one');
	});

	it('defaults users to student and rejects unsupported roles', async () => {
		documentClientMock.on(PutCommand).resolves({});
		const user = await userRepository.create({
			email: 'student@example.com',
			passwordHash: 'hashed-password',
			name: 'Student',
		});
		assert.equal(user.role, 'student');

		await assert.rejects(
			userRepository.create({
				email: 'admin@example.com',
				passwordHash: 'hashed-password',
				name: 'Admin',
				role: 'owner',
			}),
		);
		assert.equal(documentClientMock.commandCalls(PutCommand).length, 1);
	});

	it('updates a password hash with an existing-account condition', async () => {
		documentClientMock.on(UpdateCommand).resolves({
			Attributes: {
				email: 'student@example.com',
				name: 'Student',
				role: 'student',
				passwordHash: 'new-hash',
			},
		});

		const updated = await userRepository.updatePassword(
			'STUDENT@example.com',
			'new-hash',
		);
		const input = documentClientMock.commandCalls(UpdateCommand)[0].args[0].input;
		assert.equal(updated.email, 'student@example.com');
		assert.equal(updated.passwordHash, 'new-hash');
		assert.equal(input.TableName, 'users-test');
		assert.deepEqual(input.Key, { email: 'student@example.com' });
		assert.equal(input.ConditionExpression, 'attribute_exists(#email)');
		assert.equal(input.ExpressionAttributeValues[':passwordHash'], 'new-hash');
	});

	it('reads users by normalized email with a consistent read', async () => {
		documentClientMock
			.on(GetCommand)
			.resolves({
				Item: {
					userId: 'a'.repeat(24),
					email: 'teacher@example.com',
					role: 'teacher',
				},
			});

		assert.deepEqual(await userRepository.findByEmail('TEACHER@EXAMPLE.COM'), {
			email: 'teacher@example.com',
			role: 'teacher',
			_id: 'a'.repeat(24),
		});
		assert.deepEqual(documentClientMock.commandCalls(GetCommand)[0].args[0].input, {
			TableName: 'users-test',
			Key: { email: 'teacher@example.com' },
			ConsistentRead: true,
		});
	});

	it('verifies registered student emails without returning user credentials', async () => {
		documentClientMock.on(GetCommand).callsFake(({ Key }) => ({
			Item:
				Key.email === 'student@example.com'
					? {
							email: 'student@example.com',
							role: 'student',
							passwordHash: 'secret',
						}
					: {
							email: 'teacher@example.com',
							role: 'teacher',
						},
		}));

		assert.deepEqual(
			await userRepository.findStudentsByEmails([
				'STUDENT@example.com',
				'teacher@example.com',
			]),
			[{ email: 'student@example.com' }],
		);
		const calls = documentClientMock.commandCalls(GetCommand);
		assert.equal(calls.length, 2);
		assert.ok(calls.every(({ args }) => args[0].input.ConsistentRead));
	});

	it('queries a projected student roster without returning credentials', async () => {
		documentClientMock.on(QueryCommand).resolves({
			Items: [
				{ email: 'z@example.com', name: 'Zed', role: 'student', passwordHash: 'secret' },
				{ email: 'a@example.com', name: 'Amy', role: 'student', passwordHash: 'secret' },
			],
		});

		assert.deepEqual(await userRepository.listStudents(), [
			{ email: 'a@example.com', name: 'Amy' },
			{ email: 'z@example.com', name: 'Zed' },
		]);
		const input = documentClientMock.commandCalls(QueryCommand)[0].args[0].input;
		assert.equal(input.IndexName, 'role-email-index');
		assert.equal(input.KeyConditionExpression, '#role = :student');
		assert.equal(input.ProjectionExpression, '#email, #name, #role, #organizationId');
		assert.deepEqual(input.ExpressionAttributeNames, {
			'#email': 'email',
			'#name': 'name',
			'#role': 'role',
			'#organizationId': 'organizationId',
		});
		assert.deepEqual(input.ExpressionAttributeValues, { ':student': 'student' });
		assert.equal('ConsistentRead' in input, false);
	});

	it('filters student rosters to the exact organization scope', async () => {
		documentClientMock.on(QueryCommand).resolves({
			Items: [
				{ email: 'one@nims.com', name: 'One', role: 'student', organizationId: 'nims' },
				{ email: 'two@ghrce.org', name: 'Two', role: 'student', organizationId: 'ghrce' },
			],
		});

		assert.deepEqual(await userRepository.listStudents('nims'), [
			{ email: 'one@nims.com', name: 'One' },
		]);
	});
});
