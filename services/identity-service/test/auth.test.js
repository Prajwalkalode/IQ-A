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
const app = require('../src/app');
const { request, startServer } = require('../http-helper');

const users = [];
const refreshSessions = new Map();
const organizations = [];
let server;
let failFindOne = false;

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
userRepository.updatePassword = async (email, passwordHash) => {
	const user = users.find((item) => item.email === email.toLowerCase());
	if (!user) return null;
	user.passwordHash = passwordHash;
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
		failFindOne = false;
	});

	it('health check and student signup keep role server-controlled', async () => {
		assert.deepEqual(await request(server.baseUrl, '/health'), {
			status: 200,
			body: { status: 'identity-service ok' },
		});
		assert.deepEqual(await request(server.baseUrl, '/health/identity'), {
			status: 200,
			body: { status: 'identity-service ok' },
		});

		const missing = await request(server.baseUrl, '/auth/signup', {
			method: 'POST',
			body: { email: 'student@example.com', password: 'Pass12345' },
		});
		assert.equal(missing.status, 400);

		const signup = await request(server.baseUrl, '/auth/signup', {
			method: 'POST',
			body: {
				email: 'Student@Example.com',
				password: 'Pass12345',
				name: 'Student',
				role: 'admin',
			},
		});
		assert.equal(signup.status, 201);
		assert.deepEqual(signup.body, { message: 'Signup successful' });
		assert.equal(users[0].role, 'student');
		assert.equal(users[0].email, 'student@example.com');
		assert.ok(!('passwordHash' in signup.body));

		const studentToken = jwt.sign(
			{ email: 'student@example.com', role: 'student' },
			process.env.JWT_SECRET,
		);
		assert.deepEqual(await request(server.baseUrl, '/auth/profile', {
			token: studentToken,
		}), {
			status: 200,
			body: {
				name: 'Student',
				email: 'student@example.com',
				role: 'student',
			},
		});

		const duplicate = await request(server.baseUrl, '/auth/signup', {
			method: 'POST',
			body: { email: 'student@example.com', password: 'Pass12345', name: 'Again' },
		});
		assert.equal(duplicate.status, 409);
	});

	it('login issues role claims and /me requires a valid bearer token', async () => {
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
		assert.equal((await request(server.baseUrl, '/auth/me')).status, 401);
		assert.deepEqual(await request(server.baseUrl, '/auth/me', { token: login.body.token }), {
			status: 200,
			body: { email: 'teacher@example.com', role: 'teacher' },
		});
		assert.equal((await request(server.baseUrl, '/auth/me', { token: 'invalid' })).status, 401);

		assert.deepEqual(await request(server.baseUrl, '/auth/profile', {
			token: login.body.token,
		}), {
			status: 200,
			body: {
				name: 'Teacher',
				email: 'teacher@example.com',
				role: 'teacher',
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
				passwordHash: 'teacher-secret',
			},
			{
				email: 'student@example.com',
				name: 'Student',
				role: 'student',
				passwordHash: 'student-secret',
			},
		);
		const teacherToken = jwt.sign(
			{ email: 'teacher@example.com', role: 'teacher' },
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
			body: { emails: ['TEACHER@example.com', 'student@example.com'] },
		}), {
			status: 200,
			body: { teachers: [{ email: 'teacher@example.com', name: 'Teacher' }] },
		});
		assert.equal((await request(server.baseUrl, '/auth/teachers/resolve', {
			method: 'POST',
			body: { emails: ['teacher@example.com'] },
		})).status, 401);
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
