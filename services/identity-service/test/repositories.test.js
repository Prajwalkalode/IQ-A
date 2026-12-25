const assert = require('node:assert/strict');
const { after, beforeEach, describe, it } = require('node:test');
const {
	DynamoDBDocumentClient,
	DeleteCommand,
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
process.env.ORGANIZATION_GROUPS_TABLE = 'organization-groups-test';

const documentClientMock = mockClient(DynamoDBDocumentClient);
const userRepository = require('../src/repositories/userRepository');
const organizationRepository = require('../src/repositories/organizationRepository');
const organizationSignupRepository = require('../src/repositories/organizationSignupRepository');
const organizationGroupRepository = require('../src/repositories/organizationGroupRepository');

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

describe('organization group repository', () => {
	it('creates scoped groups and queries them consistently', async () => {
		documentClientMock.on(PutCommand).resolves({});
		const created = await organizationGroupRepository.create({
			organizationId: 'NIMS',
			name: 'Class 8A',
			createdBy: 'Teacher@nims.com',
		});
		const putInput = documentClientMock.commandCalls(PutCommand)[0].args[0].input;
		assert.equal(putInput.TableName, 'organization-groups-test');
		assert.equal(putInput.Item.organizationId, 'nims');
		assert.equal(putInput.Item.name, 'Class 8A');
		assert.equal(putInput.Item.createdBy, 'teacher@nims.com');
		assert.equal(putInput.ConditionExpression, 'attribute_not_exists(#organizationId)');
		assert.equal(typeof created.createdAt, 'string');
		assert.deepEqual(created.members, []);

		documentClientMock.on(QueryCommand).resolves({ Items: [putInput.Item] });
		const listed = await organizationGroupRepository.listByOrganization('nims');
		assert.equal(listed.length, 1);
		assert.equal(listed[0].groupId, created.groupId);
		const queryInput = documentClientMock.commandCalls(QueryCommand)[0].args[0].input;
		assert.equal(queryInput.ConsistentRead, true);
	});

	it('reads groups consistently and atomically renames and changes membership', async () => {
		documentClientMock.on(GetCommand).resolves({
			Item: {
				organizationId: 'nims',
				groupId: 'class-8a',
				name: 'Class 8A',
				members: new Set(['one@nims.com']),
			},
		});
		const found = await organizationGroupRepository.findById('nims', 'class-8a');
		assert.deepEqual(found.members, ['one@nims.com']);
		assert.equal(documentClientMock.commandCalls(GetCommand)[0].args[0].input.ConsistentRead, true);

		documentClientMock.on(UpdateCommand).resolves({
			Attributes: {
				organizationId: 'nims',
				groupId: 'class-8a',
				name: 'Class 8B',
				members: new Set(['one@nims.com', 'two@nims.com']),
			},
		});
		const renamed = await organizationGroupRepository.rename('nims', 'class-8a', 'Class 8B');
		assert.equal(renamed.name, 'Class 8B');
		const added = await organizationGroupRepository.addMembers(
			'nims',
			'class-8a',
			['two@nims.com'],
		);
		assert.deepEqual(added.members, ['one@nims.com', 'two@nims.com']);
		const removeInput = documentClientMock.commandCalls(UpdateCommand)[1].args[0].input;
		assert.match(removeInput.UpdateExpression, /ADD #members :members/);
		assert.ok(removeInput.ExpressionAttributeNames['#members']);

		documentClientMock.on(UpdateCommand).resolves({
			Attributes: {
				organizationId: 'nims',
				groupId: 'class-8a',
				name: 'Class 8B',
				members: new Set(['two@nims.com']),
			},
		});
		const removed = await organizationGroupRepository.removeMembers(
			'nims',
			'class-8a',
			['one@nims.com'],
		);
		assert.deepEqual(removed.members, ['two@nims.com']);
	});

	it('conditionally deletes only the group in the requested organization', async () => {
		documentClientMock.on(DeleteCommand).resolves({
			Attributes: {
				organizationId: 'nims',
				groupId: 'class-8a',
				name: 'Class 8A',
				members: new Set(['one@nims.com']),
			},
		});
		const removed = await organizationGroupRepository.remove('nims', 'class-8a');
		assert.equal(removed.organizationId, 'nims');
		const input = documentClientMock.commandCalls(DeleteCommand)[0].args[0].input;
		assert.match(input.ConditionExpression, /#organizationId/);
		assert.ok(input.ExpressionAttributeNames['#groupId']);
	});
});

describe('organization signup repository', () => {
	it('atomically creates a unique organization, domain reservation, and first org admin', async () => {
		documentClientMock.on(TransactWriteCommand).resolves({});

		const created = await organizationSignupRepository.create({
			organizationId: 'Sample-School',
			organizationName: 'Sample School',
			emailDomain: '@Example.edu',
			adminName: 'Organization Admin',
			email: 'Admin@Example.edu',
			passwordHash: 'hashed-password',
		});
		const input = documentClientMock.commandCalls(TransactWriteCommand)[0].args[0].input;
		const [organizationPut, domainPut, userPut] = input.TransactItems;

		assert.equal(input.TransactItems.length, 3);
		assert.equal(organizationPut.Put.TableName, 'organizations-test');
		assert.equal(organizationPut.Put.Item.organizationId, 'sample-school');
		assert.equal(organizationPut.Put.ConditionExpression, 'attribute_not_exists(#organizationId)');
		assert.equal(domainPut.Put.Item.organizationId, '__domain__example.edu');
		assert.equal(domainPut.Put.ConditionExpression, 'attribute_not_exists(#organizationId)');
		assert.equal(userPut.Put.TableName, 'users-test');
		assert.equal(userPut.Put.Item.email, 'admin@example.edu');
		assert.equal(userPut.Put.Item.role, 'org_admin');
		assert.equal(userPut.Put.Item.organizationId, 'sample-school');
		assert.equal(userPut.Put.ConditionExpression, 'attribute_not_exists(#email)');
		assert.equal(created.organization.emailDomain, 'example.edu');
		assert.equal(created.user.passwordHash, 'hashed-password');
		assert.equal(created.organization.createdAt, created.organization.updatedAt);
		assert.equal(created.user.createdAt, created.user.updatedAt);
		assert.equal(typeof created.user.createdAt, 'string');
	});

	it('maps conditional conflicts to email or organization conflicts', async () => {
		documentClientMock.on(TransactWriteCommand).rejects({
			name: 'TransactionCanceledException',
			CancellationReasons: [
				{ Code: 'None' },
				{ Code: 'None' },
				{ Code: 'ConditionalCheckFailed' },
			],
		});
		await assert.rejects(
			organizationSignupRepository.create({
				organizationId: 'school-one',
				organizationName: 'School One',
				emailDomain: 'school-one.example',
				adminName: 'Admin',
				email: 'admin@school-one.example',
				passwordHash: 'hashed-password',
			}),
			{ code: 'ORGANIZATION_SIGNUP_EMAIL_TAKEN' },
		);

		documentClientMock.reset();
		documentClientMock.on(TransactWriteCommand).rejects({
			name: 'TransactionCanceledException',
			CancellationReasons: [
				{ Code: 'None' },
				{ Code: 'ConditionalCheckFailed' },
				{ Code: 'None' },
			],
		});
		await assert.rejects(
			organizationSignupRepository.create({
				organizationId: 'school-two',
				organizationName: 'School Two',
				emailDomain: 'school-two.example',
				adminName: 'Admin',
				email: 'admin@school-two.example',
				passwordHash: 'hashed-password',
			}),
			{ code: 'ORGANIZATION_SIGNUP_CONFLICT' },
		);
	});

	it('checks for consistent conflict records when transaction reasons are omitted', async () => {
		documentClientMock.on(TransactWriteCommand).rejects({
			name: 'TransactionCanceledException',
		});
		documentClientMock.on(GetCommand).callsFake(async (input) =>
			input.TableName === 'users-test'
				? { Item: { email: 'admin@school.example' } }
				: {},
		);

		await assert.rejects(
			organizationSignupRepository.create({
				organizationId: 'school-one',
				organizationName: 'School One',
				emailDomain: 'school.example',
				adminName: 'Admin',
				email: 'admin@school.example',
				passwordHash: 'hashed-password',
			}),
			{ code: 'ORGANIZATION_SIGNUP_EMAIL_TAKEN' },
		);
		assert.equal(documentClientMock.commandCalls(GetCommand).length, 3);
		assert.ok(
			documentClientMock.commandCalls(GetCommand).every(
				({ args }) => args[0].input.ConsistentRead === true,
			),
		);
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
		assert.equal(user.mustChangePassword, false);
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

	it('sets the first-login password-change flag when an admin resets a password', async () => {
		documentClientMock.on(UpdateCommand).resolves({
			Attributes: {
				email: 'student@example.com',
				passwordHash: 'temporary-hash',
				mustChangePassword: true,
			},
		});

		const updated = await userRepository.updatePassword(
			'STUDENT@example.com',
			'temporary-hash',
			true,
		);
		const input = documentClientMock.commandCalls(UpdateCommand)[0].args[0].input;
		assert.equal(updated.mustChangePassword, true);
		assert.match(input.UpdateExpression, /#mustChangePassword = :mustChangePassword/);
		assert.equal(input.ExpressionAttributeNames['#mustChangePassword'], 'mustChangePassword');
		assert.equal(input.ExpressionAttributeValues[':mustChangePassword'], true);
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

	it('limits an allowed-role organization account list to the supplied roles', async () => {
		documentClientMock.on(QueryCommand).callsFake(({ ExpressionAttributeValues }) => {
			const role = ExpressionAttributeValues[':role'];
			return {
				Items: [
					{
						email: `${role}@example.com`,
						name: role,
						role,
						organizationId: 'org-one',
					},
				],
			};
		});

		const accounts = await userRepository.listOrganizationAccounts(
			'org-one',
			undefined,
			['teacher', 'student'],
		);
		assert.deepEqual(accounts.map((account) => account.role), ['student', 'teacher']);
		assert.deepEqual(
			documentClientMock.commandCalls(QueryCommand).map(
				({ args }) => args[0].input.ExpressionAttributeValues[':role'],
			).sort(),
			['student', 'teacher'],
		);
	});

	it('conditionally updates and deletes an account within its organization and role', async () => {
		documentClientMock.on(UpdateCommand).resolves({
			Attributes: {
				email: 'teacher@nims.com',
				name: 'Updated',
				role: 'teacher',
				organizationId: 'nims',
			},
		});
		const updated = await userRepository.updateOrganizationAccount(
			'teacher@nims.com',
			'nims',
			'teacher',
			{ name: 'Updated' },
		);
		assert.equal(updated.name, 'Updated');
		const updateInput = documentClientMock.commandCalls(UpdateCommand)[0].args[0].input;
		assert.equal(
			updateInput.ConditionExpression,
			'attribute_exists(#email) AND #organizationId = :organizationId AND #role = :role',
		);
		assert.deepEqual(updateInput.ExpressionAttributeNames, {
			'#email': 'email',
			'#organizationId': 'organizationId',
			'#role': 'role',
			'#updatedAt': 'updatedAt',
			'#name': 'name',
		});

		documentClientMock.on(DeleteCommand).resolves({
			Attributes: {
				email: 'teacher@nims.com',
				role: 'teacher',
				organizationId: 'nims',
			},
		});
		assert.equal(
			(await userRepository.removeOrganizationAccount(
				'teacher@nims.com',
				'nims',
				'teacher',
			)).email,
			'teacher@nims.com',
		);
		const deleteInput = documentClientMock.commandCalls(DeleteCommand)[0].args[0].input;
		assert.match(deleteInput.ConditionExpression, /#organizationId = :organizationId/);
		assert.equal(
			deleteInput.ConditionExpression,
			'attribute_exists(#email) AND #organizationId = :organizationId AND #role = :role',
		);
	});
});
