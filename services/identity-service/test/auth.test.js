const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { after, before, beforeEach, describe, it } = require('node:test');
const { createHash } = require('node:crypto');

process.env.JWT_SECRET = 'identity-service-test-secret';
process.env.INTERNAL_API_KEY = 'identity-service-test-internal-key';
process.env.ORGANIZATIONS_TABLE = 'organizations-test';

const userRepository = require('../src/repositories/userRepository');
const refreshTokenRepository = require('../src/repositories/refreshTokenRepository');
const organizationRepository = require('../src/repositories/organizationRepository');
const organizationSignupRepository = require('../src/repositories/organizationSignupRepository');
const organizationGroupRepository = require('../src/repositories/organizationGroupRepository');
const app = require('../src/app');
const { request, startServer } = require('../http-helper');

const users = [];
const refreshSessions = new Map();
const organizations = [];
const groups = new Map();
let server;
let failFindOne = false;

function groupKey(organizationId, groupId) {
	return `${organizationId}:${groupId}`;
}

function copyGroup(group) {
	return group
		? { ...group, members: [...group.members].sort() }
		: null;
}

organizationGroupRepository.create = async (input) => {
	const now = new Date().toISOString();
	const group = {
		groupId: `group-${groups.size + 1}`,
		...input,
		members: new Set(),
		createdAt: now,
		updatedAt: now,
	};
	groups.set(groupKey(group.organizationId, group.groupId), group);
	return copyGroup(group);
};
organizationGroupRepository.findById = async (organizationId, groupId) =>
	copyGroup(groups.get(groupKey(organizationId, groupId)));
organizationGroupRepository.listByOrganization = async (organizationId) =>
	[...groups.values()]
		.filter((group) => group.organizationId === organizationId)
		.map(copyGroup);
organizationGroupRepository.rename = async (organizationId, groupId, name) => {
	const group = groups.get(groupKey(organizationId, groupId));
	if (!group) return null;
	group.name = name;
	group.updatedAt = new Date().toISOString();
	return copyGroup(group);
};
organizationGroupRepository.addMembers = async (organizationId, groupId, emails) => {
	const group = groups.get(groupKey(organizationId, groupId));
	if (!group) return null;
	emails.forEach((email) => group.members.add(email));
	group.updatedAt = new Date().toISOString();
	return copyGroup(group);
};
organizationGroupRepository.removeMembers = async (organizationId, groupId, emails) => {
	const group = groups.get(groupKey(organizationId, groupId));
	if (!group) return null;
	emails.forEach((email) => group.members.delete(email));
	group.updatedAt = new Date().toISOString();
	return copyGroup(group);
};
organizationGroupRepository.remove = async (organizationId, groupId) => {
	const key = groupKey(organizationId, groupId);
	const group = groups.get(key);
	if (!group) return null;
	groups.delete(key);
	return copyGroup(group);
};

userRepository.create = async (data) => {
	const email = data.email.toLowerCase();
	if (users.some((user) => user.email === email)) {
		const error = new Error('Duplicate email');
		error.name = 'ConditionalCheckFailedException';
		throw error;
	}

	const now = new Date().toISOString();
	const user = {
		_id: String(users.length + 1).padStart(24, '0'),
		...data,
		email,
		createdAt: now,
		updatedAt: now,
	};
	users.push(user);
	return user;
};
userRepository.findByEmail = async (email) => {
	if (failFindOne) {
		throw new Error('Database unavailable');
	}
	return users.find((user) => user.email === email.toLowerCase()) || null;
};
userRepository.updatePassword = async (email, passwordHash, mustChangePassword) => {
	const user = users.find((item) => item.email === email.toLowerCase());
	if (!user) return null;
	user.passwordHash = passwordHash;
	if (typeof mustChangePassword === 'boolean') {
		user.mustChangePassword = mustChangePassword;
	}
	user.updatedAt = new Date().toISOString();
	return user;
};
userRepository.updateAccount = async (email, updates) => {
	const user = users.find((item) => item.email === email.toLowerCase());
	if (!user) return null;
	Object.assign(user, updates, { updatedAt: new Date().toISOString() });
	return user;
};
userRepository.remove = async (email) => {
	const index = users.findIndex((item) => item.email === email.toLowerCase());
	if (index < 0) return null;
	return users.splice(index, 1)[0];
};
userRepository.listByRole = async (role) =>
	users.filter((user) => user.role === role);
userRepository.listOrganizationAccounts = async (organizationId, role, allowedRoles) =>
	users
		.filter(
			(user) =>
				user.organizationId === organizationId &&
				(!role || user.role === role) &&
				(allowedRoles || ['org_manager', 'teacher', 'student']).includes(user.role),
		)
		.map(({ email, name, role: accountRole, gender, organizationId: userOrganizationId }) => ({
			email,
			name,
			role: accountRole,
			...(gender ? { gender } : {}),
			organizationId: userOrganizationId,
		}));
userRepository.updateOrganizationAccount = async (email, organizationId, role, updates) => {
	const user = users.find(
		(item) =>
			item.email === email.toLowerCase() &&
			item.organizationId === organizationId &&
			item.role === role,
	);
	if (!user) return null;
	Object.assign(user, updates, { updatedAt: new Date().toISOString() });
	return user;
};
userRepository.removeOrganizationAccount = async (email, organizationId, role) => {
	const index = users.findIndex(
		(item) =>
			item.email === email.toLowerCase() &&
			item.organizationId === organizationId &&
			item.role === role,
	);
	if (index < 0) return null;
	return users.splice(index, 1)[0];
};
organizationRepository.create = async (organization) => {
	if (
		organizations.some(
			(item) =>
				item.organizationId === organization.organizationId ||
				item.emailDomain === organization.emailDomain,
		)
	) {
		return null;
	}
	const now = new Date().toISOString();
	const created = {
		...organization,
		status: organization.status || 'active',
		createdAt: now,
		updatedAt: now,
	};
	organizations.push(created);
	return created;
};
organizationRepository.findById = async (organizationId) =>
	organizations.find((item) => item.organizationId === organizationId.toLowerCase()) || null;
organizationRepository.list = async () =>
	organizations.slice();
organizationRepository.update = async (organizationId, updates) => {
	const organization = organizations.find(
		(item) => item.organizationId === organizationId.toLowerCase(),
	);
	if (!organization) return null;
	if (
		organization.emailDomain &&
		updates.emailDomain &&
		updates.emailDomain !== organization.emailDomain
	) {
		const error = new Error(
			'Organization email domain cannot be changed after it has been set',
		);
		error.code = 'ORGANIZATION_DOMAIN_LOCKED';
		throw error;
	}
	Object.assign(organization, updates, { updatedAt: new Date().toISOString() });
	return organization;
};
organizationRepository.remove = async (organizationId) => {
	const index = organizations.findIndex(
		(item) => item.organizationId === organizationId.toLowerCase(),
	);
	if (index < 0) return null;
	return organizations.splice(index, 1)[0];
};
organizationSignupRepository.create = async (input) => {
	if (users.some((user) => user.email === input.email)) {
		const error = new Error('Email already exists');
		error.code = 'ORGANIZATION_SIGNUP_EMAIL_TAKEN';
		throw error;
	}
	const organization = await organizationRepository.create({
		organizationId: input.organizationId,
		name: input.organizationName,
		emailDomain: input.emailDomain,
	});
	if (!organization) {
		const error = new Error('Organization already exists');
		error.code = 'ORGANIZATION_SIGNUP_CONFLICT';
		throw error;
	}
	try {
		const user = await userRepository.create({
			email: input.email,
			passwordHash: input.passwordHash,
			name: input.adminName,
			role: 'org_admin',
			organizationId: input.organizationId,
		});
		return { organization, user };
	} catch (error) {
		await organizationRepository.remove(input.organizationId);
		throw error;
	}
};
userRepository.listStudents = async (organizationId) =>
	users
		.filter(
			(user) =>
				user.role === 'student' &&
				(organizationId === undefined
					? true
					: organizationId === null
						? !user.organizationId
						: user.organizationId === organizationId),
		)
		.map(({ name, email }) => ({ name, email }));
userRepository.findStudentsByEmails = async (emails, organizationId) =>
	users
		.filter(
			(user) =>
				user.role === 'student' &&
				user.organizationId === organizationId &&
				emails.includes(user.email),
		)
		.map(({ email }) => ({ email }));
refreshTokenRepository.create = async (session) => {
	refreshSessions.set(session.sessionId, { ...session });
};
refreshTokenRepository.findBySessionId = async (sessionId) => {
	return refreshSessions.get(sessionId) || null;
};
refreshTokenRepository.rotate = async ({
	sessionId,
	currentTokenHash,
	nextTokenHash,
	now,
	updatedAt,
}) => {
	const session = refreshSessions.get(sessionId);
	if (!session || session.tokenHash !== currentTokenHash || session.expiresAt <= now) {
		const error = new Error('Refresh token condition failed');
		error.name = 'ConditionalCheckFailedException';
		throw error;
	}
	session.tokenHash = nextTokenHash;
	session.updatedAt = updatedAt;
};
refreshTokenRepository.revoke = async ({ sessionId, tokenHash }) => {
	const session = refreshSessions.get(sessionId);
	if (!session || session.tokenHash !== tokenHash) {
		const error = new Error('Refresh token condition failed');
		error.name = 'ConditionalCheckFailedException';
		throw error;
	}
	refreshSessions.delete(sessionId);
};

describe('identity-service HTTP routes', () => {
	before(async () => {
		server = await startServer(app);
	});

	after(async () => {
		await server.close();
	});

	beforeEach(() => {
		users.length = 0;
		refreshSessions.clear();
		organizations.length = 0;
		groups.clear();
		failFindOne = false;
	});

	it('does not expose retired signup, identity, or organization detail routes', async () => {
		for (const [path, method] of [
			['/auth/signup', 'POST'],
			['/auth/me', 'GET'],
			['/auth/organizations/org-one', 'GET'],
		]) {
			const response = await fetch(`${server.baseUrl}${path}`, { method });
			assert.equal(response.status, 404);
		}
	});

	it('creates an organization with its first admin', async () => {
		assert.deepEqual(await request(server.baseUrl, '/health'), {
			status: 200,
			body: { status: 'identity-service ok' },
		});
		assert.deepEqual(await request(server.baseUrl, '/health/identity'), {
			status: 200,
			body: { status: 'identity-service ok' },
		});

		const invalidSignup = await request(server.baseUrl, '/auth/organization-signup', {
			method: 'POST',
			body: {
				organizationId: 'x',
				organizationName: 'Sample School',
				emailDomain: 'example.edu',
				adminName: 'Organization Admin',
				emailLocalPart: 'first.admin',
				password: 'Pass12345',
			},
		});
		assert.equal(invalidSignup.status, 400);

		const signup = await request(server.baseUrl, '/auth/organization-signup', {
			method: 'POST',
			body: {
				organizationId: 'Sample-School',
				organizationName: ' Sample School ',
				emailDomain: '@Example.edu',
				adminName: ' Organization Admin ',
				emailLocalPart: 'First.Admin',
				password: 'Pass12345',
				role: 'admin',
			},
		});
		assert.equal(signup.status, 201);
		assert.deepEqual(signup.body, { message: 'Organization signup successful' });
		assert.equal(users[0].role, 'org_admin');
		assert.equal(users[0].email, 'first.admin@example.edu');
		assert.equal(users[0].organizationId, 'sample-school');
		assert.equal(organizations[0].emailDomain, 'example.edu');
		assert.ok(!('passwordHash' in signup.body));

		const duplicate = await request(server.baseUrl, '/auth/organization-signup', {
			method: 'POST',
			body: {
				organizationId: 'another-school',
				organizationName: 'Another School',
				emailDomain: 'example.edu',
				adminName: 'Same Admin',
				emailLocalPart: 'first.admin',
				password: 'Pass12345',
			},
		});
		assert.equal(duplicate.status, 409);
		assert.deepEqual(await request(server.baseUrl, '/auth/profile', {
			token: jwt.sign(
				{
					email: 'first.admin@example.edu',
					name: 'Organization Admin',
					role: 'org_admin',
					organizationId: 'sample-school',
				},
				process.env.JWT_SECRET,
			),
		}), {
			status: 200,
			body: {
				name: 'Organization Admin',
				email: 'first.admin@example.edu',
				role: 'org_admin',
				mustChangePassword: false,
				organizationId: 'sample-school',
				emailDomain: 'example.edu',
			},
		});
	});

	it('login issues role claims and profile requires a valid bearer token', async () => {
		const passwordHash = await bcrypt.hash('TeacherPass123', 10);
		users.push({
			_id: '000000000000000000000002',
			email: 'teacher@example.com',
			passwordHash,
			name: 'Teacher',
			role: 'teacher',
			gender: 'female',
			createdAt: new Date().toISOString(),
			updatedAt: new Date().toISOString(),
		});

		assert.equal((await request(server.baseUrl, '/auth/login', {
			method: 'POST',
			body: { email: 'teacher@example.com', password: 'wrong' },
		})).status, 401);
		assert.equal((await request(server.baseUrl, '/auth/login', {
			method: 'POST',
			body: { email: 'missing@example.com', password: 'wrong' },
		})).body.error, 'Invalid credentials');

		const login = await request(server.baseUrl, '/auth/login', {
			method: 'POST',
			body: { email: 'teacher@example.com', password: 'TeacherPass123' },
		});
		assert.equal(login.status, 200);
		const claims = jwt.verify(login.body.token, process.env.JWT_SECRET);
		assert.equal(claims.email, 'teacher@example.com');
		assert.equal(claims.name, 'Teacher');
		assert.equal(claims.role, 'teacher');
		assert.equal(claims.mustChangePassword, false);
		assert.equal(typeof claims.exp, 'number');
		assert.equal(login.body.expiresIn, 3600);
		assert.match(login.body.refreshToken, /^[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}$/i);
		const refreshHash = createHash('sha256')
			.update(login.body.refreshToken)
			.digest('hex');
		assert.equal(
			refreshSessions.get(login.body.refreshToken.split('.')[0]).tokenHash,
			refreshHash,
		);
		assert.deepEqual(await request(server.baseUrl, '/auth/profile', {
			token: login.body.token,
		}), {
			status: 200,
			body: {
				name: 'Teacher',
				email: 'teacher@example.com',
				role: 'teacher',
				mustChangePassword: false,
				gender: 'female',
			},
		});
		assert.equal((await request(server.baseUrl, '/auth/profile')).status, 401);

		failFindOne = true;
		assert.deepEqual(await request(server.baseUrl, '/auth/profile', {
			token: login.body.token,
		}), {
			status: 500,
			body: { error: 'Internal server error' },
		});
	});

	it('requires provisioned accounts to change their temporary password before accessing services', async () => {
		users.push({
			email: 'new.student@example.com',
			name: 'New Student',
			role: 'org_admin',
			organizationId: 'example',
			passwordHash: await bcrypt.hash('Temporary123', 10),
			mustChangePassword: true,
		});
		const login = await request(server.baseUrl, '/auth/login', {
			method: 'POST',
			body: { email: 'new.student@example.com', password: 'Temporary123' },
		});
		assert.equal(login.status, 200);
		assert.equal(jwt.verify(login.body.token, process.env.JWT_SECRET).mustChangePassword, true);
		assert.deepEqual(await request(server.baseUrl, '/auth/profile', {
			token: login.body.token,
		}), {
			status: 200,
			body: {
				name: 'New Student',
				email: 'new.student@example.com',
				role: 'org_admin',
				organizationId: 'example',
				mustChangePassword: true,
			},
		});
		assert.equal((await request(server.baseUrl, '/auth/groups', {
			token: login.body.token,
		})).status, 403);
		assert.equal((await request(server.baseUrl, '/auth/password/change', {
			method: 'POST',
			token: login.body.token,
			body: {
				currentPassword: 'Incorrect123',
				newPassword: 'Permanent123',
			},
		})).status, 401);
		assert.equal(users[0].mustChangePassword, true);
		const changed = await request(server.baseUrl, '/auth/password/change', {
			method: 'POST',
			token: login.body.token,
			body: {
				currentPassword: 'Temporary123',
				newPassword: 'Permanent123',
			},
		});
		assert.equal(changed.status, 200);
		assert.equal(typeof changed.body.token, 'string');
		assert.equal(changed.body.mustChangePassword, false);
		assert.equal(jwt.verify(changed.body.token, process.env.JWT_SECRET).mustChangePassword, false);
		assert.equal(users[0].mustChangePassword, false);
		assert.deepEqual(await request(server.baseUrl, '/auth/groups', {
			token: changed.body.token,
		}), { status: 200, body: { groups: [] } });
		const nextLogin = await request(server.baseUrl, '/auth/login', {
			method: 'POST',
			body: { email: 'new.student@example.com', password: 'Permanent123' },
		});
		assert.equal(nextLogin.status, 200);
		assert.equal(jwt.verify(nextLogin.body.token, process.env.JWT_SECRET).mustChangePassword, false);
	});

	it('checks an account email and updates a password temporarily without verification', async () => {
		users.push({
			email: 'student@example.com',
			name: 'Student',
			role: 'student',
			passwordHash: await bcrypt.hash('OldPassword123', 10),
		});

		assert.deepEqual(await request(server.baseUrl, '/auth/password/check', {
			method: 'POST',
			body: { email: 'STUDENT@example.com' },
		}), {
			status: 200,
			body: { exists: true },
		});
		assert.deepEqual(await request(server.baseUrl, '/auth/password/check', {
			method: 'POST',
			body: { email: 'missing@example.com' },
		}), {
			status: 200,
			body: { exists: false },
		});

		const reset = await request(server.baseUrl, '/auth/password/reset', {
			method: 'POST',
			body: { email: 'STUDENT@example.com', password: 'NewPassword123' },
		});
		assert.equal(reset.status, 200);
		assert.deepEqual(reset.body, { message: 'Password updated' });
		assert.equal(
			await bcrypt.compare('NewPassword123', users[0].passwordHash),
			true,
		);
	});

	it('limits the student roster to teachers and admins and returns no credential data', async () => {
		users.push(
			{
				email: 'teacher@example.com',
				name: 'Teacher',
				role: 'teacher',
				organizationId: 'example',
				passwordHash: 'teacher-secret',
			},
			{
				email: 'student@example.com',
				name: 'Student',
				role: 'student',
				organizationId: 'example',
				passwordHash: 'student-secret',
			},
		);
		const teacherToken = jwt.sign(
			{ email: 'teacher@example.com', role: 'teacher', organizationId: 'example' },
			process.env.JWT_SECRET,
		);
		const studentToken = jwt.sign(
			{ email: 'student@example.com', role: 'student' },
			process.env.JWT_SECRET,
		);

		assert.equal((await request(server.baseUrl, '/auth/students')).status, 401);
		assert.equal((await request(server.baseUrl, '/auth/students', {
			token: studentToken,
		})).status, 403);
		assert.deepEqual(await request(server.baseUrl, '/auth/students', {
			token: teacherToken,
		}), {
			status: 200,
			body: { students: [{ name: 'Student', email: 'student@example.com' }] },
		});
		const unscopedTeacherToken = jwt.sign(
			{ email: 'teacher@example.com', role: 'teacher' },
			process.env.JWT_SECRET,
		);
		assert.equal((await request(server.baseUrl, '/auth/students', {
			token: unscopedTeacherToken,
		})).status, 403);
		assert.equal((await request(server.baseUrl, '/auth/students/verify', {
			method: 'POST',
			token: unscopedTeacherToken,
			body: { studentEmails: ['student@example.com'], scope: 'global' },
		})).status, 403);
		assert.deepEqual(await request(server.baseUrl, '/auth/students/verify', {
			method: 'POST',
			token: teacherToken,
			body: {
				studentEmails: ['STUDENT@example.com', 'teacher@example.com'],
				scope: 'global',
			},
		}), {
			status: 200,
			body: { registeredEmails: ['student@example.com'] },
		});
		assert.equal((await request(server.baseUrl, '/auth/students/verify', {
			method: 'POST',
			token: studentToken,
			body: { studentEmails: ['student@example.com'] },
		})).status, 403);
		assert.equal((await request(server.baseUrl, '/auth/students/verify', {
			method: 'POST',
			token: teacherToken,
			body: {
				studentEmails: ['STUDENT@example.com', 'student@example.com'],
				scope: 'global',
			},
		})).status, 400);
		assert.deepEqual(await request(server.baseUrl, '/auth/teachers/resolve', {
			method: 'POST',
			internalKey: process.env.INTERNAL_API_KEY,
			body: {
				emails: ['TEACHER@example.com', 'student@example.com'],
				organizationId: 'example',
			},
		}), {
			status: 200,
			body: { teachers: [{ email: 'teacher@example.com', name: 'Teacher' }] },
		});
		assert.equal((await request(server.baseUrl, '/auth/teachers/resolve', {
			method: 'POST',
			body: { emails: ['teacher@example.com'] },
		})).status, 401);
	});

	it('lets organization admins view and rename only their own organization', async () => {
		await organizationRepository.create({
			organizationId: 'org-one',
			name: 'Organization One',
			emailDomain: 'one.example',
		});
		const orgAdminToken = jwt.sign(
			{ email: 'admin@one.example', role: 'org_admin', organizationId: 'org-one' },
			process.env.JWT_SECRET,
		);
		const managerToken = jwt.sign(
			{ email: 'manager@one.example', role: 'org_manager', organizationId: 'org-one' },
			process.env.JWT_SECRET,
		);

		const details = await request(server.baseUrl, '/auth/organization', {
			token: orgAdminToken,
		});
		assert.equal(details.status, 200);
		assert.equal(details.body.organizationId, 'org-one');
		assert.equal(details.body.emailDomain, 'one.example');
		assert.equal(details.body.status, 'active');

		const renamed = await request(server.baseUrl, '/auth/organization', {
			method: 'PATCH',
			token: orgAdminToken,
			body: { name: 'Updated Organization' },
		});
		assert.equal(renamed.status, 200);
		assert.equal(renamed.body.name, 'Updated Organization');
		assert.equal(renamed.body.emailDomain, 'one.example');
		assert.equal(renamed.body.status, 'active');

		assert.equal((await request(server.baseUrl, '/auth/organization', {
			method: 'PATCH',
			token: orgAdminToken,
			body: { name: 'Attempted takeover', organizationId: 'other-org' },
		})).status, 400);
		assert.equal((await request(server.baseUrl, '/auth/organization', {
			token: managerToken,
		})).status, 403);
	});

	it('allows product admins to create, list, update, and delete organizations', async () => {
		const adminToken = jwt.sign(
			{ email: 'admin@example.com', role: 'admin' },
			process.env.JWT_SECRET,
		);
		const created = await request(server.baseUrl, '/auth/organizations', {
			method: 'POST',
			token: adminToken,
			body: {
				organizationId: 'org-one',
				name: 'Organization One',
				emailDomain: 'nims.com',
			},
		});
		assert.equal(created.status, 201);
		assert.equal(created.body.organizationId, 'org-one');
		assert.equal(created.body.emailDomain, 'nims.com');
		assert.equal((await request(server.baseUrl, '/auth/organizations', {
			method: 'POST',
			token: adminToken,
			body: {
				organizationId: 'org-two',
				name: 'Another Organization',
				emailDomain: '@NIMS.com',
			},
		})).status, 409);

		const listed = await request(server.baseUrl, '/auth/organizations', {
			token: adminToken,
		});
		assert.equal(listed.status, 200);
		assert.equal(listed.body.length, 1);

		const updated = await request(server.baseUrl, '/auth/organizations/org-one', {
			method: 'PATCH',
			token: adminToken,
			body: { name: 'Organization One Updated', status: 'inactive' },
		});
		assert.equal(updated.status, 200);
		assert.equal(updated.body.name, 'Organization One Updated');
		assert.equal(updated.body.status, 'inactive');
		assert.equal((await request(server.baseUrl, '/auth/organizations/org-one', {
			method: 'PATCH',
			token: adminToken,
			body: { emailDomain: 'other.com' },
		})).status, 409);

		const removed = await request(server.baseUrl, '/auth/organizations/org-one', {
			method: 'DELETE',
			token: adminToken,
		});
		assert.equal(removed.status, 200);
		assert.deepEqual(removed.body, { message: 'Organization deleted' });
	});

	it('allows product admins to list, update, and delete organization admins', async () => {
		const adminToken = jwt.sign(
			{ email: 'admin@example.com', role: 'admin' },
			process.env.JWT_SECRET,
		);
		await organizationRepository.create({
			organizationId: 'org-one',
			name: 'Organization One',
			emailDomain: 'nims.com',
		});
		const created = await request(server.baseUrl, '/auth/org-admins', {
			method: 'POST',
			token: adminToken,
			body: {
				email: 'org-admin@nims.com',
				password: 'Pass12345',
				name: 'Organization Admin',
				organizationId: 'org-one',
			},
		});
		assert.equal(created.status, 201);

		const listed = await request(server.baseUrl, '/auth/organizations/org-one/org-admins', {
			token: adminToken,
		});
		assert.equal(listed.status, 200);
		assert.equal(listed.body.orgAdmins.length, 1);
		assert.equal(listed.body.orgAdmins[0].email, 'org-admin@nims.com');

		const updated = await request(server.baseUrl, '/auth/org-admins/org-admin@nims.com', {
			method: 'PATCH',
			token: adminToken,
			body: { name: 'Updated Organization Admin' },
		});
		assert.equal(updated.status, 200);
		assert.equal(updated.body.name, 'Updated Organization Admin');

		const removed = await request(server.baseUrl, '/auth/org-admins/org-admin@nims.com', {
			method: 'DELETE',
			token: adminToken,
		});
		assert.equal(removed.status, 200);
		assert.deepEqual(removed.body, { message: 'Organization admin deleted' });
	});

	it('creates organization-scoped roles with product and organization authority', async () => {
		const adminToken = jwt.sign(
			{ email: 'admin@example.com', role: 'admin' },
			process.env.JWT_SECRET,
		);
		const orgAdminToken = jwt.sign(
			{
				email: 'org-admin@example.com',
				role: 'org_admin',
				organizationId: 'org-one',
			},
			process.env.JWT_SECRET,
		);
		const studentToken = jwt.sign(
			{ email: 'student@example.com', role: 'student' },
			process.env.JWT_SECRET,
		);
		await organizationRepository.create({
			organizationId: 'org-one',
			name: 'Organization One',
			emailDomain: 'nims.com',
		});

		assert.equal((await request(server.baseUrl, '/auth/org-admins', {
			method: 'POST',
			token: studentToken,
			body: {
				email: 'denied@example.com',
				password: 'Pass12345',
				name: 'Denied',
				organizationId: 'org-one',
			},
		})).status, 403);

		const orgAdmin = await request(server.baseUrl, '/auth/org-admins', {
			method: 'POST',
			token: adminToken,
			body: {
				email: 'org-admin@other.com',
				password: 'Pass12345',
				name: 'Organization Admin',
				organizationId: 'org-one',
			},
		});
		assert.equal(orgAdmin.status, 400);
		const validOrgAdmin = await request(server.baseUrl, '/auth/org-admins', {
			method: 'POST',
			token: adminToken,
			body: {
				email: 'org-admin@nims.com',
				password: 'Pass12345',
				name: 'Organization Admin',
				organizationId: 'org-one',
			},
		});
		assert.equal(validOrgAdmin.status, 201);

		assert.equal((await request(server.baseUrl, '/auth/org-managers', {
			method: 'POST',
			token: orgAdminToken,
			body: {
				email: 'org-manager@other.com',
				password: 'Pass12345',
				name: 'Organization Manager',
			},
		})).status, 400);
		const orgManager = await request(server.baseUrl, '/auth/org-managers', {
			method: 'POST',
			token: orgAdminToken,
			body: {
				email: 'org-manager@nims.com',
				password: 'Pass12345',
				name: 'Organization Manager',
			},
		});
		assert.equal(orgManager.status, 201);
		assert.equal(users.find((user) => user.email === 'org-admin@nims.com').organizationId, 'org-one');
		assert.equal(users.find((user) => user.email === 'org-manager@nims.com').organizationId, 'org-one');
		assert.equal(users.find((user) => user.email === 'org-manager@nims.com').role, 'org_manager');
		assert.equal(users.find((user) => user.email === 'org-admin@nims.com').mustChangePassword, true);
		assert.equal(users.find((user) => user.email === 'org-manager@nims.com').mustChangePassword, true);
	});

	it('lets organization staff manage student groups according to role permissions', async () => {
		const teacherToken = jwt.sign(
			{ email: 'teacher@nims.com', role: 'teacher', organizationId: 'nims' },
			process.env.JWT_SECRET,
		);
		const managerToken = jwt.sign(
			{ email: 'manager@nims.com', role: 'org_manager', organizationId: 'nims' },
			process.env.JWT_SECRET,
		);
		const orgAdminToken = jwt.sign(
			{ email: 'admin@nims.com', role: 'org_admin', organizationId: 'nims' },
			process.env.JWT_SECRET,
		);
		const otherOrgTeacherToken = jwt.sign(
			{ email: 'teacher@ghrce.org', role: 'teacher', organizationId: 'ghrce' },
			process.env.JWT_SECRET,
		);
		users.push(
			{ email: 'student@nims.com', name: 'NIMS Student', role: 'student', organizationId: 'nims' },
			{ email: 'student@ghrce.org', name: 'GHRCE Student', role: 'student', organizationId: 'ghrce' },
		);

		assert.equal((await request(server.baseUrl, '/auth/groups', {
			method: 'POST',
			token: managerToken,
			body: { name: ' Class 8A ' },
		})).status, 201);
		const listed = await request(server.baseUrl, '/auth/groups', { token: teacherToken });
		assert.equal(listed.status, 200);
		assert.equal(listed.body.groups.length, 1);
		assert.equal(listed.body.groups[0].name, 'Class 8A');
		const groupId = listed.body.groups[0].groupId;

		assert.equal((await request(server.baseUrl, `/auth/groups/${groupId}`, {
			token: otherOrgTeacherToken,
		})).status, 404);
		assert.equal((await request(server.baseUrl, `/auth/groups/${groupId}/members`, {
			method: 'PATCH',
			token: managerToken,
			body: { addEmails: ['student@nims.com', 'student@ghrce.org'] },
		})).status, 422);
		const added = await request(server.baseUrl, `/auth/groups/${groupId}/members`, {
			method: 'PATCH',
			token: teacherToken,
			body: { addEmails: ['STUDENT@nims.com'] },
		});
		assert.equal(added.status, 200);
		assert.equal(added.body.group.memberCount, 1);
		const detail = await request(server.baseUrl, `/auth/groups/${groupId}`, {
			token: teacherToken,
		});
		assert.deepEqual(detail.body.group.members, [{
			email: 'student@nims.com',
			name: 'NIMS Student',
		}]);

		assert.equal((await request(server.baseUrl, `/auth/groups/${groupId}`, {
			method: 'PATCH',
			token: teacherToken,
			body: { name: 'Class 8B' },
		})).status, 403);
		const renamed = await request(server.baseUrl, `/auth/groups/${groupId}`, {
			method: 'PATCH',
			token: managerToken,
			body: { name: 'Class 8B' },
		});
		assert.equal(renamed.status, 200);
		assert.equal(renamed.body.group.name, 'Class 8B');
		assert.equal((await request(server.baseUrl, `/auth/groups/${groupId}`, {
			method: 'DELETE',
			token: managerToken,
		})).status, 403);

		const internalMembers = await request(
			server.baseUrl,
			'/auth/groups/internal/members',
			{
				method: 'POST',
				internalKey: process.env.INTERNAL_API_KEY,
				body: { organizationId: 'nims', groupIds: [groupId] },
			},
		);
		assert.deepEqual(internalMembers.body.studentEmails, ['student@nims.com']);
		const internalApiKey = process.env.INTERNAL_API_KEY;
		delete process.env.INTERNAL_API_KEY;
		let unconfiguredInternalRequest;
		try {
			unconfiguredInternalRequest = await request(
				server.baseUrl,
				'/auth/groups/internal/members',
				{ method: 'POST', body: { organizationId: 'nims', groupIds: [groupId] } },
			);
		} finally {
			process.env.INTERNAL_API_KEY = internalApiKey;
		}
		assert.equal(unconfiguredInternalRequest.status, 401);
		const removed = await request(server.baseUrl, `/auth/groups/${groupId}/members`, {
			method: 'PATCH',
			token: teacherToken,
			body: { removeEmails: ['student@nims.com'] },
		});
		assert.equal(removed.status, 200);
		assert.equal(removed.body.group.memberCount, 0);

		assert.deepEqual(await request(server.baseUrl, `/auth/groups/${groupId}`, {
			method: 'DELETE',
			token: orgAdminToken,
		}), {
			status: 200,
			body: { message: 'Group deleted' },
		});
		assert.equal((await request(server.baseUrl, `/auth/groups/${groupId}`, {
			token: managerToken,
		})).status, 404);
	});

	it('lets organization admins and managers manage only authorized accounts in their organization', async () => {
		const orgAdminToken = jwt.sign(
			{ email: 'admin@nims.com', role: 'org_admin', organizationId: 'nims' },
			process.env.JWT_SECRET,
		);
		const otherOrgAdminToken = jwt.sign(
			{ email: 'admin@ghrce.org', role: 'org_admin', organizationId: 'ghrce' },
			process.env.JWT_SECRET,
		);
		const orgManagerToken = jwt.sign(
			{ email: 'manager@nims.com', role: 'org_manager', organizationId: 'nims' },
			process.env.JWT_SECRET,
		);
		const productAdminToken = jwt.sign(
			{ email: 'admin@example.com', role: 'admin' },
			process.env.JWT_SECRET,
		);
		await organizationRepository.create({
			organizationId: 'nims',
			name: 'NIMS',
			emailDomain: 'nims.com',
		});

		await organizationRepository.create({
			organizationId: 'ghrce',
			name: 'GHRCE',
			emailDomain: 'ghrce.org',
		});
		users.push(
			{
				email: 'teacher@nims.com',
				name: 'NIMS Teacher',
				role: 'teacher',
				gender: 'female',
				organizationId: 'nims',
				passwordHash: 'secret-hash',
			},
			{
				email: 'student@ghrce.org',
				name: 'GHRCE Student',
				role: 'student',
				organizationId: 'ghrce',
				passwordHash: 'other-secret',
			},
			{
				email: 'admin@nims.com',
				name: 'NIMS Admin',
				role: 'org_admin',
				organizationId: 'nims',
				passwordHash: 'admin-secret',
			},
			{
				email: 'manager@nims.com',
				name: 'NIMS Manager',
				role: 'org_manager',
				organizationId: 'nims',
				passwordHash: 'manager-secret',
			},
			{
				email: 'student@nims.com',
				name: 'NIMS Student',
				role: 'student',
				organizationId: 'nims',
				passwordHash: 'student-secret',
			},
		);

		assert.deepEqual(await request(server.baseUrl, '/auth/organization/accounts/all', {
			token: orgAdminToken,
		}), {
			status: 200,
			body: {
				accounts: [{
					email: 'teacher@nims.com',
					name: 'NIMS Teacher',
					role: 'teacher',
					gender: 'female',
					organizationId: 'nims',
				}, {
					email: 'manager@nims.com',
					name: 'NIMS Manager',
					role: 'org_manager',
					organizationId: 'nims',
				}, {
					email: 'student@nims.com',
					name: 'NIMS Student',
					role: 'student',
					organizationId: 'nims',
				}],
			},
		});
		assert.equal((await request(
			server.baseUrl,
			'/auth/organization/accounts/all',
			{ token: otherOrgAdminToken },
		)).body.accounts.some((account) => account.email === 'teacher@nims.com'), false);
		const managerAccounts = await request(
			server.baseUrl,
			'/auth/organization/accounts/all',
			{ token: orgManagerToken },
		);
		assert.equal(managerAccounts.status, 200);
		assert.deepEqual(managerAccounts.body.accounts.map((account) => account.role), [
			'teacher',
			'student',
		]);
		assert.equal((await request(
			server.baseUrl,
			'/auth/organization/accounts/org_manager',
			{ token: orgManagerToken },
		)).status, 403);
		assert.equal((await request(
			server.baseUrl,
			'/auth/organization/accounts/org_manager/manager%40nims.com',
			{ method: 'PATCH', token: orgManagerToken, body: { name: 'Escalated' } },
		)).status, 403);
		assert.equal((await request(
			server.baseUrl,
			'/auth/organization/accounts/org_manager/manager%40nims.com',
			{ method: 'DELETE', token: orgManagerToken },
		)).status, 403);

		const managerUpdated = await request(
			server.baseUrl,
			'/auth/organization/accounts/teacher/teacher%40nims.com',
			{
				method: 'PATCH',
				token: orgManagerToken,
				body: { name: 'Updated by Manager' },
			},
		);
		assert.equal(managerUpdated.status, 200);
		assert.equal(managerUpdated.body.name, 'Updated by Manager');
		assert.equal((await request(
			server.baseUrl,
			'/auth/organization/accounts/student/student%40nims.com',
			{ method: 'DELETE', token: orgManagerToken },
		)).status, 200);
		assert.equal((await request(
			server.baseUrl,
			'/auth/organization/accounts/student/student%40ghrce.org',
			{
				method: 'PATCH',
				token: orgManagerToken,
				body: { name: 'Cross-tenant edit' },
			},
		)).status, 404);
		const managerCreatedTeacher = await request(server.baseUrl, '/auth/teachers', {
			method: 'POST',
			token: orgManagerToken,
			body: {
				email: 'new.teacher@nims.com',
				password: 'Pass12345',
				name: 'New Teacher',
				gender: 'female',
			},
		});
		assert.equal(managerCreatedTeacher.status, 201);
		assert.equal(
			users.find((user) => user.email === 'new.teacher@nims.com').organizationId,
			'nims',
		);
		const managerCreatedStudent = await request(server.baseUrl, '/auth/students', {
			method: 'POST',
			token: orgManagerToken,
			body: {
				email: 'new.student@nims.com',
				password: 'Pass12345',
				name: 'New Student',
				organizationId: 'ghrce',
			},
		});
		assert.equal(managerCreatedStudent.status, 201);
		assert.equal(
			users.find((user) => user.email === 'new.student@nims.com').organizationId,
			'nims',
		);
		const orgAdminCreatedStudent = await request(server.baseUrl, '/auth/students', {
			method: 'POST',
			token: orgAdminToken,
			body: {
				email: 'admin.created.student@nims.com',
				password: 'Pass12345',
				name: 'Admin Created Student',
			},
		});
		assert.equal(orgAdminCreatedStudent.status, 201);
		assert.equal(
			users.find((user) => user.email === 'admin.created.student@nims.com').organizationId,
			'nims',
		);
		const managerCreatedStudentWithoutOrganizationId = await request(
			server.baseUrl,
			'/auth/students',
			{
				method: 'POST',
				token: orgManagerToken,
				body: {
					email: 'manager.created.student@nims.com',
					password: 'Pass12345',
					name: 'Manager Created Student',
				},
			},
		);
		assert.equal(managerCreatedStudentWithoutOrganizationId.status, 201);
		assert.equal(
			users.find((user) => user.email === 'manager.created.student@nims.com').organizationId,
			'nims',
		);
		assert.equal((await request(server.baseUrl, '/auth/students', {
			method: 'POST',
			token: productAdminToken,
			body: {
				email: 'admin.missing.organization@nims.com',
				password: 'Pass12345',
				name: 'Missing Organization Student',
			},
		})).status, 400);
		assert.equal((await request(server.baseUrl, '/auth/org-managers', {
			method: 'POST',
			token: orgManagerToken,
			body: {
				email: 'new.manager@nims.com',
				password: 'Pass12345',
				name: 'New Manager',
			},
		})).status, 403);

		const updated = await request(
			server.baseUrl,
			'/auth/organization/accounts/teacher/teacher%40nims.com',
			{
				method: 'PATCH',
				token: orgAdminToken,
				body: { name: 'Updated Teacher', password: 'NewPassword123' },
			},
		);
		assert.equal(updated.status, 200);
		assert.equal(updated.body.name, 'Updated Teacher');
		assert.equal('passwordHash' in updated.body, false);
		assert.equal(
			await bcrypt.compare('NewPassword123', users.find((user) => user.email === 'teacher@nims.com').passwordHash),
			true,
		);
		assert.equal((await request(
			server.baseUrl,
			'/auth/organization/accounts/teacher/teacher%40nims.com',
			{
				method: 'PATCH',
				token: otherOrgAdminToken,
				body: { name: 'Cross-tenant edit' },
			},
		)).status, 404);
		assert.equal((await request(
			server.baseUrl,
			'/auth/organization/accounts/org_admin/admin%40nims.com',
			{
				method: 'DELETE',
				token: orgAdminToken,
			},
		)).status, 400);
		assert.deepEqual(await request(
			server.baseUrl,
			'/auth/organization/accounts/teacher/teacher%40nims.com',
			{
				method: 'DELETE',
				token: orgAdminToken,
			},
		), {
			status: 200,
			body: { message: 'Organization account deleted' },
		});
	});

	it('checks organization account email availability for authorized scoped roles only', async () => {
		const orgAdminToken = jwt.sign(
			{ email: 'admin@nims.com', role: 'org_admin', organizationId: 'nims' },
			process.env.JWT_SECRET,
		);
		const managerToken = jwt.sign(
			{ email: 'manager@nims.com', role: 'org_manager', organizationId: 'nims' },
			process.env.JWT_SECRET,
		);
		const teacherToken = jwt.sign(
			{ email: 'teacher@nims.com', role: 'teacher', organizationId: 'nims' },
			process.env.JWT_SECRET,
		);
		await organizationRepository.create({
			organizationId: 'nims',
			name: 'NIMS',
			emailDomain: 'nims.com',
		});
		users.push({
			email: 'teacher@nims.com',
			name: 'NIMS Teacher',
			role: 'teacher',
			organizationId: 'nims',
			passwordHash: 'secret-hash',
		});

		assert.deepEqual(
			await request(
				server.baseUrl,
				'/auth/organization/accounts/teacher/email-availability?email=teacher%40nims.com',
				{ token: orgAdminToken },
			),
			{ status: 200, body: { available: false } },
		);
		assert.deepEqual(
			await request(
				server.baseUrl,
				'/auth/organization/accounts/teacher/email-availability?email=new.teacher%40nims.com',
				{ token: managerToken },
			),
			{ status: 200, body: { available: true } },
		);
		assert.equal((await request(
			server.baseUrl,
			'/auth/organization/accounts/org_manager/email-availability?email=new%40nims.com',
			{ token: managerToken },
		)).status, 403);
		assert.equal((await request(
			server.baseUrl,
			'/auth/organization/accounts/teacher/email-availability?email=teacher%40nims.com',
			{ token: teacherToken },
		)).status, 403);
		assert.equal((await request(
			server.baseUrl,
			'/auth/organization/accounts/teacher/email-availability?email=other%40example.com',
			{ token: orgAdminToken },
		)).status, 400);
		assert.equal((await request(
			server.baseUrl,
			'/auth/organization/accounts/teacher/email-availability?email=teacher%40nims.com',
		)).status, 401);
	});

	it('admin and organization account roles can create teacher accounts', async () => {
		const studentToken = jwt.sign(
			{ email: 'student@example.com', role: 'student' },
			process.env.JWT_SECRET,
		);
		const adminToken = jwt.sign(
			{ email: 'admin@example.com', role: 'admin' },
			process.env.JWT_SECRET,
		);
		assert.equal((await request(server.baseUrl, '/auth/teachers', {
			method: 'POST',
			token: studentToken,
			body: { email: 'teacher@example.com', password: 'Pass12345', name: 'Teacher' },
		})).status, 403);

		assert.equal((await request(server.baseUrl, '/auth/teachers', {
			method: 'POST',
			token: adminToken,
			body: { email: 'teacher@example.com', password: 'Pass12345', name: 'Teacher' },
		})).status, 400);
		assert.equal((await request(server.baseUrl, '/auth/teachers', {
			method: 'POST',
			token: adminToken,
			body: {
				email: 'teacher@example.com',
				password: 'Pass12345',
				name: 'Teacher',
				gender: 'unspecified',
			},
		})).status, 400);

		const created = await request(server.baseUrl, '/auth/teachers', {
			method: 'POST',
			token: adminToken,
			body: {
				email: 'teacher@example.com',
				password: 'Pass12345',
				name: 'Teacher',
				gender: 'other',
			},
		});
		assert.equal(created.status, 201);
		assert.equal(users[0].role, 'teacher');
		assert.equal(users[0].gender, 'other');

		failFindOne = true;
		const failedLogin = await request(server.baseUrl, '/auth/login', {
			method: 'POST',
			body: { email: 'teacher@example.com', password: 'Pass12345' },
		});
		assert.deepEqual(failedLogin, {
			status: 500,
			body: { error: 'Internal server error' },
		});
	});

	it('rotates refresh tokens and rejects a previously used token', async () => {
		users.push({
			_id: '000000000000000000000003',
			email: 'student@example.com',
			passwordHash: await bcrypt.hash('StudentPass123', 10),
			name: 'Student',
			role: 'student',
			createdAt: new Date().toISOString(),
			updatedAt: new Date().toISOString(),
		});
		const login = await request(server.baseUrl, '/auth/login', {
			method: 'POST',
			body: { email: 'student@example.com', password: 'StudentPass123' },
		});
		const sessionId = login.body.refreshToken.split('.')[0];
		const absoluteExpiry = refreshSessions.get(sessionId).expiresAt;
		users[0].role = 'teacher';

		const refreshed = await request(server.baseUrl, '/auth/refresh', {
			method: 'POST',
			body: { refreshToken: login.body.refreshToken },
		});

		assert.equal(refreshed.status, 200);
		assert.equal(refreshed.body.expiresIn, 3600);
		assert.notEqual(refreshed.body.token, login.body.token);
		assert.notEqual(refreshed.body.refreshToken, login.body.refreshToken);
		assert.equal(
			jwt.verify(refreshed.body.token, process.env.JWT_SECRET).role,
			'teacher',
		);
		assert.equal(
			jwt.verify(refreshed.body.token, process.env.JWT_SECRET).name,
			'Student',
		);
		assert.equal(refreshSessions.get(sessionId).expiresAt, absoluteExpiry);
		assert.equal((await request(server.baseUrl, '/auth/refresh', {
			method: 'POST',
			body: { refreshToken: login.body.refreshToken },
		})).status, 401);
		assert.equal((await request(server.baseUrl, '/auth/refresh', {
			method: 'POST',
			body: { refreshToken: refreshed.body.refreshToken },
		})).status, 200);
	});

	it('rejects expired refresh sessions and revokes refresh credentials on logout', async () => {
		users.push({
			_id: '000000000000000000000004',
			email: 'student@example.com',
			passwordHash: await bcrypt.hash('StudentPass123', 10),
			name: 'Student',
			role: 'student',
			createdAt: new Date().toISOString(),
			updatedAt: new Date().toISOString(),
		});
		const login = await request(server.baseUrl, '/auth/login', {
			method: 'POST',
			body: { email: 'student@example.com', password: 'StudentPass123' },
		});
		const sessionId = login.body.refreshToken.split('.')[0];
		refreshSessions.get(sessionId).expiresAt = Math.floor(Date.now() / 1000) - 1;
		assert.equal((await request(server.baseUrl, '/auth/refresh', {
			method: 'POST',
			body: { refreshToken: login.body.refreshToken },
		})).status, 401);

		refreshSessions.get(sessionId).expiresAt = Math.floor(Date.now() / 1000) + 60;
		assert.deepEqual(await request(server.baseUrl, '/auth/logout', {
			method: 'POST',
			body: { refreshToken: login.body.refreshToken },
		}), { status: 204, body: undefined });
		assert.equal((await request(server.baseUrl, '/auth/refresh', {
			method: 'POST',
			body: { refreshToken: login.body.refreshToken },
		})).status, 401);
		assert.deepEqual(await request(server.baseUrl, '/auth/logout', {
			method: 'POST',
			body: { refreshToken: login.body.refreshToken },
		}), { status: 204, body: undefined });
	});
});
