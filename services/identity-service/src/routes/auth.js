const express = require('express');
const bcrypt = require('bcrypt');
const { z } = require('zod');

const userRepository = require('../repositories/userRepository');
const refreshTokenRepository = require('../repositories/refreshTokenRepository');
const organizationRepository = require('../repositories/organizationRepository');
const organizationSignupRepository = require('../repositories/organizationSignupRepository');
const organizationGroupRepository = require('../repositories/organizationGroupRepository');
const { teacherGenderSchema } = require('../schemas/userSchema');
const {
	organizationCreateSchema,
	organizationUpdateSchema,
} = require('../schemas/organizationSchema');
const {
	verifyToken,
	verifyTokenAllowingPasswordChange,
} = require('../middleware/verifyToken');
const requireRole = require('../middleware/requireRole');
const {
	ACCESS_TOKEN_TTL_SECONDS,
	createAccessToken,
	createRefreshCredential,
	createRefreshSession,
	hashesMatch,
	parseRefreshCredential,
} = require('../services/authCredentials');

const router = express.Router();
const studentVerificationSchema = z.object({
	studentEmails: z
		.array(z.string().trim().email().toLowerCase())
		.min(1)
		.max(100)
		.refine((emails) => new Set(emails).size === emails.length),
	organizationId: z.string().trim().toLowerCase().min(1).optional(),
	scope: z.literal('global').optional(),
});

const teacherResolutionSchema = z.object({
	emails: z
		.array(z.string().trim().email().toLowerCase())
		.min(1)
		.max(100),
	organizationId: z.string().trim().toLowerCase().min(1).optional(),
});

const passwordCheckSchema = z.object({
	email: z.string().trim().email().toLowerCase(),
});

const organizationAccountEmailAvailabilitySchema = z.object({
	email: z.string().trim().email().toLowerCase(),
});

const passwordResetSchema = z.object({
	email: z.string().trim().email().toLowerCase(),
	password: z.string().min(8).max(128),
});

const passwordChangeSchema = z.object({
	currentPassword: z.string().min(1).max(128),
	newPassword: z.string().min(8).max(128),
}).strict();

const organizationAccountSchema = z.object({
	email: z.string().trim().email().toLowerCase(),
	password: z.string().min(8).max(128),
	name: z.string().trim().min(1),
	organizationId: z.string().trim().toLowerCase().min(1).optional(),
	gender: teacherGenderSchema.optional(),
});

const organizationStudentSchema = z.object({
	email: z.string().trim().email().toLowerCase(),
	password: z.string().min(8).max(128),
	name: z.string().trim().min(1),
	organizationId: z.string().trim().toLowerCase().min(1).optional(),
});

const orgAdminUpdateSchema = z.object({
	name: z.string().trim().min(1).max(100).optional(),
	password: z.string().min(8).max(128).optional(),
	organizationId: z.string().trim().min(1).max(40).optional(),
}).refine(
	(value) => Object.keys(value).length > 0,
	'At least one organization admin field is required',
);

const organizationAccountUpdateSchema = z.object({
	name: z.string().trim().min(1).max(100).optional(),
	password: z.string().min(8).max(128).optional(),
	gender: teacherGenderSchema.optional(),
}).refine(
	(value) => Object.keys(value).length > 0,
	'At least one account field is required',
);

const organizationNameUpdateSchema = z.object({
	name: z.string().trim().min(1).max(100),
}).strict();
const organizationGroupCreateSchema = z.object({
	name: z.string().trim().min(1).max(80),
}).strict();
const organizationGroupMembersSchema = z.object({
	addEmails: z.array(z.string().trim().email().toLowerCase()).max(100).default([]),
	removeEmails: z.array(z.string().trim().email().toLowerCase()).max(100).default([]),
}).strict().refine(
	({ addEmails, removeEmails }) =>
		(addEmails.length > 0 || removeEmails.length > 0) &&
		new Set(addEmails).size === addEmails.length &&
		new Set(removeEmails).size === removeEmails.length &&
		!addEmails.some((email) => removeEmails.includes(email)),
	'Provide unique, non-overlapping students to add or remove',
);
const organizationGroupIdsSchema = z.object({
	organizationId: z.string().trim().toLowerCase().min(1),
	groupIds: z.array(z.string().trim().min(1).max(80)).min(1).max(100),
}).strict();

const organizationAccountRoles = ['org_manager', 'teacher', 'student'];
const organizationManagerAccountRoles = ['teacher', 'student'];
const organizationGroupRoles = ['org_admin', 'org_manager', 'teacher'];

function organizationGroupScope(req, res) {
	if (!organizationGroupRoles.includes(req.user.role)) {
		res.status(403).json({ error: 'Forbidden' });
		return null;
	}
	if (!req.user.organizationId) {
		res.status(403).json({ error: 'Organization scope is required' });
		return null;
	}
	return req.user.organizationId;
}

function groupSummary(group) {
	const { members, ...summary } = group;
	return { ...summary, memberCount: members.length };
}

const organizationSignupSchema = z.object({
	organizationId: organizationCreateSchema.shape.organizationId,
	organizationName: organizationCreateSchema.shape.name,
	emailDomain: organizationCreateSchema.shape.emailDomain,
	adminName: z.string().trim().min(1).max(100),
	emailLocalPart: z
		.string()
		.trim()
		.toLowerCase()
		.min(1)
		.max(64)
		.regex(/^[a-z0-9._+-]+$/)
		.refine((value) => !value.startsWith('.') && !value.endsWith('.') && !value.includes('..')),
	password: z.string().min(8).max(128),
}).refine(
	({ emailLocalPart, emailDomain }) =>
		z.string().email().safeParse(`${emailLocalPart}@${emailDomain}`).success,
	'Enter a valid organization admin email',
);


function isConditionalCheckFailed(error) {
	return error && error.name === 'ConditionalCheckFailedException';
}

async function createUser({ email, password, name, role, gender, organizationId }) {
	const passwordHash = await bcrypt.hash(password, 10);
	return userRepository.create({
		email,
		passwordHash,
		name,
		role,
		gender,
		organizationId,
		mustChangePassword: true,
	});
}

function isDuplicateEmailError(error) {
	return (
		error &&
		(error.name === 'ConditionalCheckFailedException' || error.code === 11000)
	);
}

function emailMatchesOrganization(email, organization) {
	return email.toLowerCase().endsWith(`@${organization.emailDomain}`);
}

async function findAccountOrganization(res, organizationId) {
	if (!organizationId) {
		res.status(400).json({ error: 'organizationId is required' });
		return null;
	}
	const organization = await organizationRepository.findById(organizationId);
	if (!organization) {
		res.status(404).json({ error: 'Organization not found' });
		return null;
	}
	if (organization.status !== 'active') {
		res.status(409).json({ error: 'Organization is inactive' });
		return null;
	}
	if (!organization.emailDomain) {
		res.status(409).json({ error: 'Organization email domain is not configured' });
		return null;
	}
	return organization;
}

router.post('/organization-signup', async (req, res) => {
	const parsed = organizationSignupSchema.safeParse(req.body);
	if (!parsed.success) {
		return res.status(400).json({
			error: parsed.error.issues[0]?.message || 'Invalid organization signup',
		});
	}

	try {
		const { organizationId, organizationName, emailDomain, adminName, emailLocalPart, password } =
			parsed.data;
		const passwordHash = await bcrypt.hash(password, 10);
		await organizationSignupRepository.create({
			organizationId,
			organizationName,
			emailDomain,
			adminName,
			email: `${emailLocalPart}@${emailDomain}`,
			passwordHash,
		});
		return res.status(201).json({ message: 'Organization signup successful' });
	} catch (error) {
		if (error.code === 'ORGANIZATION_SIGNUP_EMAIL_TAKEN') {
			return res.status(409).json({ error: 'Email already exists' });
		}
		if (error.code === 'ORGANIZATION_SIGNUP_CONFLICT' || isDuplicateEmailError(error)) {
			return res.status(409).json({
				error: 'Organization ID or email domain is already assigned',
			});
		}
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.post('/login', async (req, res) => {
	const { email, password } = req.body;

	if (!email || !password) {
		return res.status(401).json({ error: 'Invalid credentials' });
	}

	try {
		const user = await userRepository.findByEmail(email);
		const validPassword = user ? await bcrypt.compare(password, user.passwordHash) : false;

		if (!validPassword) {
			return res.status(401).json({ error: 'Invalid credentials' });
		}

		if (!process.env.JWT_SECRET) {
			return res.status(500).json({ error: 'Internal server error' });
		}

		const token = createAccessToken(user);
		const refreshToken = await createRefreshSession(refreshTokenRepository, user.email);

		return res.status(200).json({
			token,
			refreshToken,
			expiresIn: ACCESS_TOKEN_TTL_SECONDS,
		});
	} catch {
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.post('/password/check', async (req, res) => {
	const parsed = passwordCheckSchema.safeParse(req.body);
	if (!parsed.success) {
		return res.status(400).json({ error: 'A valid email is required' });
	}
	try {
		const user = await userRepository.findByEmail(parsed.data.email);
		return res.status(200).json({ exists: Boolean(user) });
	} catch {
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.post('/password/reset', async (req, res) => {
	const parsed = passwordResetSchema.safeParse(req.body);
	if (!parsed.success) {
		return res.status(400).json({ error: 'A valid email and 8-character password are required' });
	}
	try {
		const existing = await userRepository.findByEmail(parsed.data.email);
		if (!existing) {
			return res.status(404).json({ error: 'Account not found' });
		}
		const passwordHash = await bcrypt.hash(parsed.data.password, 10);
		const updated = await userRepository.updatePassword(parsed.data.email, passwordHash);
		if (!updated) {
			return res.status(404).json({ error: 'Account not found' });
		}
		return res.status(200).json({ message: 'Password updated' });
	} catch {
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.post('/password/change', verifyTokenAllowingPasswordChange, async (req, res) => {
	const parsed = passwordChangeSchema.safeParse(req.body);
	if (!parsed.success) {
		return res.status(400).json({ error: 'A current password and valid new password are required' });
	}
	try {
		const user = await userRepository.findByEmail(req.user.email);
		if (!user) {
			return res.status(404).json({ error: 'Account not found' });
		}
		const currentPasswordValid = await bcrypt.compare(
			parsed.data.currentPassword,
			user.passwordHash,
		);
		if (!currentPasswordValid) {
			return res.status(401).json({ error: 'Current password is incorrect' });
		}
		if (parsed.data.currentPassword === parsed.data.newPassword) {
			return res.status(400).json({ error: 'Choose a password different from your current password' });
		}
		const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
		const updated = await userRepository.updatePassword(
			user.email,
			passwordHash,
			false,
		);
		if (!updated) {
			return res.status(404).json({ error: 'Account not found' });
		}
		return res.status(200).json({
			token: createAccessToken(updated),
			mustChangePassword: false,
		});
	} catch (error) {
		console.error('Failed to change account password', error);
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.post('/refresh', async (req, res) => {
	const credential = parseRefreshCredential(req.body?.refreshToken);
	if (!credential) {
		return res.status(401).json({ error: 'Invalid refresh token' });
	}

	if (!process.env.JWT_SECRET) {
		return res.status(500).json({ error: 'Internal server error' });
	}

	try {
		const session = await refreshTokenRepository.findBySessionId(credential.sessionId);
		const now = Math.floor(Date.now() / 1000);
		if (
			!session ||
			session.expiresAt <= now ||
			!hashesMatch(session.tokenHash, credential.tokenHash)
		) {
			return res.status(401).json({ error: 'Invalid refresh token' });
		}

		const user = await userRepository.findByEmail(session.email);
		if (!user) {
			await refreshTokenRepository.revoke(credential);
			return res.status(401).json({ error: 'Invalid refresh token' });
		}

		const nextCredential = createRefreshCredential(credential.sessionId);
		const accessToken = createAccessToken(user);
		const updatedAt = new Date().toISOString();
		await refreshTokenRepository.rotate({
			sessionId: credential.sessionId,
			currentTokenHash: credential.tokenHash,
			nextTokenHash: nextCredential.tokenHash,
			now,
			updatedAt,
		});

		return res.status(200).json({
			token: accessToken,
			refreshToken: nextCredential.refreshToken,
			expiresIn: ACCESS_TOKEN_TTL_SECONDS,
		});
	} catch (error) {
		if (isConditionalCheckFailed(error)) {
			return res.status(401).json({ error: 'Invalid refresh token' });
		}
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.post('/logout', async (req, res) => {
	const credential = parseRefreshCredential(req.body?.refreshToken);
	if (!credential) {
		return res.status(204).end();
	}

	try {
		await refreshTokenRepository.revoke(credential);
		return res.status(204).end();
	} catch (error) {
		if (isConditionalCheckFailed(error)) {
			return res.status(204).end();
		}
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.post('/organizations', verifyToken, requireRole('admin'), async (req, res) => {
	const parsed = organizationCreateSchema.safeParse(req.body);
	if (!parsed.success) {
		return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid organization' });
	}
	try {
		const organization = await organizationRepository.create(parsed.data);
		if (!organization) {
			return res.status(409).json({
				error: 'Organization ID or email domain is already assigned',
			});
		}
		return res.status(201).json(organization);
	} catch (error) {
		if (error.code === 'ORGANIZATION_DOMAIN_TAKEN') {
			return res.status(409).json({ error: error.message });
		}
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.get('/organizations', verifyToken, requireRole('admin'), async (_req, res) => {
	try {
		return res.status(200).json(await organizationRepository.list());
	} catch {
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.patch('/organizations/:organizationId', verifyToken, requireRole('admin'), async (req, res) => {
	const parsed = organizationUpdateSchema.safeParse(req.body);
	if (!parsed.success) {
		return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid organization update' });
	}
	try {
		const organization = await organizationRepository.update(
			req.params.organizationId,
			parsed.data,
		);
		if (!organization) {
			return res.status(404).json({ error: 'Organization not found' });
		}
		return res.status(200).json(organization);
	} catch (error) {
		if (
			error.code === 'ORGANIZATION_DOMAIN_LOCKED' ||
			error.code === 'ORGANIZATION_DOMAIN_TAKEN'
		) {
			return res.status(409).json({ error: error.message });
		}
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.delete('/organizations/:organizationId', verifyToken, requireRole('admin'), async (req, res) => {
	const organizationId = req.params.organizationId.trim().toLowerCase();
	try {
		const organization = await organizationRepository.findById(organizationId);
		if (!organization) {
			return res.status(404).json({ error: 'Organization not found' });
		}
		for (const role of ['org_admin', 'org_manager', 'teacher', 'student']) {
			const accounts = await userRepository.listByRole(role);
			if (accounts.some((account) => account.organizationId === organizationId)) {
				return res.status(409).json({
					error: 'Organization has linked accounts',
				});
			}
		}
		const removed = await organizationRepository.remove(organizationId);
		if (!removed) {
			return res.status(404).json({ error: 'Organization not found' });
		}
		return res.status(200).json({ message: 'Organization deleted' });
	} catch {
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.post('/teachers', verifyToken, requireRole('admin', 'org_admin', 'org_manager'), async (req, res) => {
	const parsed = organizationAccountSchema.safeParse(req.body);
	if (!parsed.success) {
		return res.status(400).json({ error: 'Valid teacher details are required' });
	}
	if (!parsed.data.gender) {
		return res.status(400).json({
			error: 'Gender must be male, female, other, or prefer_not_to_say',
		});
	}

	try {
		const organizationId =
			req.user.role === 'admin'
				? parsed.data.organizationId
				: req.user.organizationId;
		if (req.user.role !== 'admin' && !organizationId) {
			return res.status(403).json({ error: 'Organization scope is required' });
		}
		if (organizationId) {
			const organization = await findAccountOrganization(res, organizationId);
			if (!organization) return;
			if (!emailMatchesOrganization(parsed.data.email, organization)) {
				return res.status(400).json({ error: 'Email must use the organization domain' });
			}
		}
		await createUser({
			email: parsed.data.email,
			password: parsed.data.password,
			name: parsed.data.name,
			role: 'teacher',
			gender: parsed.data.gender,
			organizationId,
		});
		return res.status(201).json({ message: 'Teacher account created' });
	} catch (error) {
		if (isDuplicateEmailError(error)) {
			return res.status(409).json({ error: 'Email already exists' });
		}

		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.get('/organization', verifyToken, requireRole('org_admin'), async (req, res) => {
	if (!req.user.organizationId) {
		return res.status(403).json({ error: 'Organization scope is required' });
	}
	try {
		const organization = await organizationRepository.findById(req.user.organizationId);
		if (!organization) {
			return res.status(404).json({ error: 'Organization not found' });
		}
		return res.status(200).json(organization);
	} catch (error) {
		console.error('Failed to load organization settings', error);
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.patch('/organization', verifyToken, requireRole('org_admin'), async (req, res) => {
	if (!req.user.organizationId) {
		return res.status(403).json({ error: 'Organization scope is required' });
	}
	const parsed = organizationNameUpdateSchema.safeParse(req.body);
	if (!parsed.success) {
		return res.status(400).json({
			error: parsed.error.issues[0]?.message || 'Invalid organization update',
		});
	}
	try {
		const organization = await organizationRepository.update(
			req.user.organizationId,
			parsed.data,
		);
		if (!organization) {
			return res.status(404).json({ error: 'Organization not found' });
		}
		return res.status(200).json(organization);
	} catch (error) {
		console.error('Failed to update organization settings', error);
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.post('/org-admins', verifyToken, requireRole('admin'), async (req, res) => {
	const parsed = organizationAccountSchema.safeParse(req.body);
	if (!parsed.success) {
		return res.status(400).json({ error: 'Valid organization admin details are required' });
	}
	if (!parsed.data.organizationId) {
		return res.status(400).json({ error: 'organizationId is required' });
	}
	try {
		const organization = await findAccountOrganization(res, parsed.data.organizationId);
		if (!organization) return;
		if (!emailMatchesOrganization(parsed.data.email, organization)) {
			return res.status(400).json({ error: 'Email must use the organization domain' });
		}
		await createUser({
			email: parsed.data.email,
			password: parsed.data.password,
			name: parsed.data.name,
			role: 'org_admin',
			organizationId: parsed.data.organizationId,
		});
		return res.status(201).json({ message: 'Organization admin created' });
	} catch (error) {
		if (isDuplicateEmailError(error)) {
			return res.status(409).json({ error: 'Email already exists' });
		}
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.get('/organizations/:organizationId/org-admins', verifyToken, requireRole('admin'), async (req, res) => {
	try {
		const organization = await organizationRepository.findById(req.params.organizationId);
		if (!organization) {
			return res.status(404).json({ error: 'Organization not found' });
		}
		const admins = await userRepository.listByRole('org_admin');
		return res.status(200).json({
			orgAdmins: admins
				.filter((admin) => admin.organizationId === req.params.organizationId.toLowerCase())
				.map(({ email, name, organizationId }) => ({ email, name, organizationId })),
		});
	} catch {
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.patch('/org-admins/:email', verifyToken, requireRole('admin'), async (req, res) => {
	const parsed = orgAdminUpdateSchema.safeParse(req.body);
	if (!parsed.success) {
		return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid organization admin update' });
	}
	try {
		const email = req.params.email.trim().toLowerCase();
		const existing = await userRepository.findByEmail(email);
		if (!existing || existing.role !== 'org_admin') {
			return res.status(404).json({ error: 'Organization admin not found' });
		}
		if (parsed.data.organizationId) {
			const organization = await findAccountOrganization(
				res,
				parsed.data.organizationId,
			);
			if (!organization) return;
			if (
				parsed.data.organizationId !== existing.organizationId &&
				!emailMatchesOrganization(email, organization)
			) {
				return res.status(400).json({ error: 'Email must use the organization domain' });
			}
		}
		const updates = {};
		if (parsed.data.name) updates.name = parsed.data.name;
		if (parsed.data.organizationId) updates.organizationId = parsed.data.organizationId;
		const updated = await userRepository.updateAccount(email, updates);
		if (!updated) {
			return res.status(404).json({ error: 'Organization admin not found' });
		}
		if (parsed.data.password) {
			const passwordHash = await bcrypt.hash(parsed.data.password, 10);
			await userRepository.updatePassword(email, passwordHash, true);
		}
		return res.status(200).json({
			email: updated.email,
			name: updated.name,
			role: updated.role,
			organizationId: updated.organizationId,
		});
	} catch {
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.delete('/org-admins/:email', verifyToken, requireRole('admin'), async (req, res) => {
	try {
		const email = req.params.email.trim().toLowerCase();
		const existing = await userRepository.findByEmail(email);
		if (!existing || existing.role !== 'org_admin') {
			return res.status(404).json({ error: 'Organization admin not found' });
		}
		const removed = await userRepository.remove(email);
		if (!removed) {
			return res.status(404).json({ error: 'Organization admin not found' });
		}
		return res.status(200).json({ message: 'Organization admin deleted' });
	} catch {
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.post('/org-managers', verifyToken, requireRole('admin', 'org_admin'), async (req, res) => {
	const parsed = organizationAccountSchema.safeParse(req.body);
	if (!parsed.success) {
		return res.status(400).json({ error: 'Valid organization manager details are required' });
	}
	const organizationId =
		req.user.role === 'admin'
			? parsed.data.organizationId
			: req.user.organizationId;
	if (!organizationId) {
		return res.status(403).json({ error: 'Organization scope is required' });
	}
	try {
		const organization = await findAccountOrganization(res, organizationId);
		if (!organization) return;
		if (!emailMatchesOrganization(parsed.data.email, organization)) {
			return res.status(400).json({ error: 'Email must use the organization domain' });
		}
		await createUser({
			email: parsed.data.email,
			password: parsed.data.password,
			name: parsed.data.name,
			role: 'org_manager',
			organizationId,
		});
		return res.status(201).json({ message: 'Organization manager created' });
	} catch (error) {
		if (isDuplicateEmailError(error)) {
			return res.status(409).json({ error: 'Email already exists' });
		}
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.post('/students', verifyToken, requireRole('admin', 'org_admin', 'org_manager'), async (req, res) => {
	const parsed = organizationStudentSchema.safeParse(req.body);
	if (!parsed.success) {
		return res.status(400).json({ error: 'Valid student details are required' });
	}
	const organizationId =
		req.user.role === 'admin'
			? parsed.data.organizationId
			: req.user.organizationId;
	if (!organizationId) {
		if (req.user.role === 'admin') {
			return res.status(400).json({ error: 'organizationId is required' });
		}
		return res.status(403).json({ error: 'Organization scope is required' });
	}
	try {
		const organization = await findAccountOrganization(res, organizationId);
		if (!organization) return;
		if (!emailMatchesOrganization(parsed.data.email, organization)) {
			return res.status(400).json({ error: 'Email must use the organization domain' });
		}
		await createUser({
			email: parsed.data.email,
			password: parsed.data.password,
			name: parsed.data.name,
			role: 'student',
			organizationId,
		});
		return res.status(201).json({ message: 'Student account created' });
	} catch (error) {
		if (isDuplicateEmailError(error)) {
			return res.status(409).json({ error: 'Email already exists' });
		}
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.get(
	'/organization/accounts/:role/email-availability',
	verifyToken,
	requireRole('org_admin', 'org_manager'),
	async (req, res) => {
		if (!req.user.organizationId) {
			return res.status(403).json({ error: 'Organization scope is required' });
		}
		const role = req.params.role;
		if (!organizationAccountRoles.includes(role)) {
			return res.status(400).json({ error: 'Invalid organization account role' });
		}
		const allowedRoles =
			req.user.role === 'org_manager'
				? organizationManagerAccountRoles
				: organizationAccountRoles;
		if (!allowedRoles.includes(role)) {
			return res.status(403).json({ error: 'This account type cannot be managed here' });
		}
		const parsed = organizationAccountEmailAvailabilitySchema.safeParse(req.query);
		if (!parsed.success) {
			return res.status(400).json({ error: 'A valid email is required' });
		}
		try {
			const organization = await findAccountOrganization(
				res,
				req.user.organizationId,
			);
			if (!organization) return;
			if (!emailMatchesOrganization(parsed.data.email, organization)) {
				return res.status(400).json({ error: 'Email must use the organization domain' });
			}
			const existing = await userRepository.findByEmail(parsed.data.email);
			return res.status(200).json({ available: !existing });
		} catch (error) {
			console.error('Failed to check organization account email availability', error);
			return res.status(500).json({ error: 'Internal server error' });
		}
	},
);

router.get(
	'/organization/accounts/:role',
	verifyToken,
	requireRole('org_admin', 'org_manager'),
	async (req, res) => {
		if (!req.user.organizationId) {
			return res.status(403).json({ error: 'Organization scope is required' });
		}
		const role = req.params.role;
		if (role !== 'all' && !organizationAccountRoles.includes(role)) {
			return res.status(400).json({ error: 'Invalid organization account role' });
		}
		const allowedRoles =
			req.user.role === 'org_manager'
				? organizationManagerAccountRoles
				: organizationAccountRoles;
		if (role !== 'all' && !allowedRoles.includes(role)) {
			return res.status(403).json({ error: 'This account type cannot be managed here' });
		}
		try {
			const accounts = await userRepository.listOrganizationAccounts(
				req.user.organizationId,
				role === 'all' ? undefined : role,
				allowedRoles,
			);
			return res.status(200).json({ accounts });
		} catch (error) {
			console.error('Failed to list organization accounts', error);
			return res.status(500).json({ error: 'Internal server error' });
		}
	},
);

router.patch(
	'/organization/accounts/:role/:email',
	verifyToken,
	requireRole('org_admin', 'org_manager'),
	async (req, res) => {
		if (!req.user.organizationId) {
			return res.status(403).json({ error: 'Organization scope is required' });
		}
		const role = req.params.role;
		if (!organizationAccountRoles.includes(role)) {
			return res.status(400).json({ error: 'Invalid organization account role' });
		}
		if (
			req.user.role === 'org_manager' &&
			!organizationManagerAccountRoles.includes(role)
		) {
			return res.status(403).json({ error: 'This account type cannot be managed here' });
		}
		const parsed = organizationAccountUpdateSchema.safeParse(req.body);
		if (!parsed.success) {
			return res.status(400).json({
				error: parsed.error.issues[0]?.message || 'Invalid account update',
			});
		}
		if (parsed.data.gender && role !== 'teacher') {
			return res.status(400).json({ error: 'Gender can only be updated for teachers' });
		}
		try {
			const updates = {};
			if (parsed.data.name) updates.name = parsed.data.name;
			if (parsed.data.gender) updates.gender = parsed.data.gender;
			if (parsed.data.password) {
				updates.passwordHash = await bcrypt.hash(parsed.data.password, 10);
				updates.mustChangePassword = true;
			}
			const updated = await userRepository.updateOrganizationAccount(
				req.params.email,
				req.user.organizationId,
				role,
				updates,
			);
			if (!updated) {
				return res.status(404).json({ error: 'Organization account not found' });
			}
			return res.status(200).json({
				email: updated.email,
				name: updated.name,
				role: updated.role,
				...(updated.gender ? { gender: updated.gender } : {}),
				organizationId: updated.organizationId,
			});
		} catch (error) {
			console.error('Failed to update organization account', error);
			return res.status(500).json({ error: 'Internal server error' });
		}
	},
);

router.delete(
	'/organization/accounts/:role/:email',
	verifyToken,
	requireRole('org_admin', 'org_manager'),
	async (req, res) => {
		if (!req.user.organizationId) {
			return res.status(403).json({ error: 'Organization scope is required' });
		}
		const role = req.params.role;
		if (!organizationAccountRoles.includes(role)) {
			return res.status(400).json({ error: 'Invalid organization account role' });
		}
		if (
			req.user.role === 'org_manager' &&
			!organizationManagerAccountRoles.includes(role)
		) {
			return res.status(403).json({ error: 'This account type cannot be managed here' });
		}
		try {
			const removed = await userRepository.removeOrganizationAccount(
				req.params.email,
				req.user.organizationId,
				role,
			);
			if (!removed) {
				return res.status(404).json({ error: 'Organization account not found' });
			}
			return res.status(200).json({ message: 'Organization account deleted' });
		} catch (error) {
			console.error('Failed to delete organization account', error);
			return res.status(500).json({ error: 'Internal server error' });
		}
	},
);

router.get('/profile', verifyTokenAllowingPasswordChange, async (req, res) => {
	try {
		const user = await userRepository.findByEmail(req.user.email);
		if (!user) {
			return res.status(404).json({ error: 'User not found' });
		}

		const profile = {
			name: user.name,
			email: user.email,
			role: user.role,
			mustChangePassword: Boolean(user.mustChangePassword),
		};
		if (user.organizationId) {
			profile.organizationId = user.organizationId;
			const organization = await organizationRepository.findById(user.organizationId);
			if (organization?.emailDomain) {
				profile.emailDomain = organization.emailDomain;
			}
		}
		if (user.role === 'teacher' && user.gender) {
			profile.gender = user.gender;
		}
		return res.status(200).json(profile);
	} catch {
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.get('/students', verifyToken, requireRole('admin', 'org_admin', 'org_manager', 'teacher'), async (req, res) => {
	try {
		if (req.user.role !== 'admin' && !req.user.organizationId) {
			return res.status(403).json({ error: 'Organization scope is required' });
		}
		return res.status(200).json({
			students:
				req.user.role === 'admin'
					? await userRepository.listStudents()
					: await userRepository.listStudents(req.user.organizationId || null),
		});
	} catch (error) {
		console.error('Failed to list students', error);
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.get('/groups', verifyToken, requireRole(...organizationGroupRoles), async (req, res) => {
	const organizationId = organizationGroupScope(req, res);
	if (!organizationId) return;
	try {
		const groups = await organizationGroupRepository.listByOrganization(organizationId);
		return res.status(200).json({ groups: groups.map(groupSummary) });
	} catch (error) {
		console.error('Failed to list organization groups', error);
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.post('/groups', verifyToken, requireRole(...organizationGroupRoles), async (req, res) => {
	const organizationId = organizationGroupScope(req, res);
	if (!organizationId) return;
	const parsed = organizationGroupCreateSchema.safeParse(req.body);
	if (!parsed.success) {
		return res.status(400).json({ error: 'Valid group details are required' });
	}
	try {
		const group = await organizationGroupRepository.create({
			organizationId,
			name: parsed.data.name,
			createdBy: req.user.email,
		});
		return res.status(201).json({ group: groupSummary(group) });
	} catch (error) {
		console.error('Failed to create organization group', error);
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.post('/groups/internal/members', async (req, res) => {
	const internalApiKey = process.env.INTERNAL_API_KEY;
	if (!internalApiKey || req.get('x-internal-key') !== internalApiKey) {
		return res.status(401).json({ error: 'Unauthorized' });
	}
	const parsed = organizationGroupIdsSchema.safeParse(req.body);
	if (!parsed.success) {
		return res.status(400).json({ error: 'Invalid organization group request' });
	}
	try {
		const groups = await Promise.all(
			parsed.data.groupIds.map((groupId) =>
				organizationGroupRepository.findById(parsed.data.organizationId, groupId),
			),
		);
		if (groups.some((group) => !group)) {
			return res.status(404).json({ error: 'One or more groups were not found' });
		}
		const memberEmails = [...new Set(groups.flatMap((group) => group.members))];
		const registeredMembers = [];
		for (let index = 0; index < memberEmails.length; index += 100) {
			registeredMembers.push(
				...(await userRepository.findStudentsByEmails(
					memberEmails.slice(index, index + 100),
					parsed.data.organizationId,
				)),
			);
		}
		return res.status(200).json({
			studentEmails: registeredMembers.map(({ email }) => email),
		});
	} catch (error) {
		console.error('Failed to resolve organization group members', error);
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.get(
	'/groups/:groupId',
	verifyToken,
	requireRole(...organizationGroupRoles),
	async (req, res) => {
		const organizationId = organizationGroupScope(req, res);
		if (!organizationId) return;
		try {
			const group = await organizationGroupRepository.findById(
				organizationId,
				req.params.groupId,
			);
			if (!group) return res.status(404).json({ error: 'Group not found' });
			const students = await userRepository.listStudents(organizationId);
			const studentsByEmail = new Map(students.map((student) => [student.email, student]));
			return res.status(200).json({
				group: {
					...groupSummary(group),
					members: group.members
						.map((email) => studentsByEmail.get(email))
						.filter(Boolean),
				},
			});
		} catch (error) {
			console.error('Failed to retrieve organization group', error);
			return res.status(500).json({ error: 'Internal server error' });
		}
	},
);

router.patch(
	'/groups/:groupId',
	verifyToken,
	requireRole('org_admin', 'org_manager'),
	async (req, res) => {
		const organizationId = organizationGroupScope(req, res);
		if (!organizationId) return;
		const parsed = organizationGroupCreateSchema.safeParse(req.body);
		if (!parsed.success) {
			return res.status(400).json({ error: 'Valid group name is required' });
		}
		try {
			const group = await organizationGroupRepository.rename(
				organizationId,
				req.params.groupId,
				parsed.data.name,
			);
			if (!group) return res.status(404).json({ error: 'Group not found' });
			return res.status(200).json({ group: groupSummary(group) });
		} catch (error) {
			console.error('Failed to rename organization group', error);
			return res.status(500).json({ error: 'Internal server error' });
		}
	},
);

router.patch(
	'/groups/:groupId/members',
	verifyToken,
	requireRole(...organizationGroupRoles),
	async (req, res) => {
		const organizationId = organizationGroupScope(req, res);
		if (!organizationId) return;
		const parsed = organizationGroupMembersSchema.safeParse(req.body);
		if (!parsed.success) {
			return res.status(400).json({ error: 'Valid group member changes are required' });
		}
		try {
			let group = await organizationGroupRepository.findById(
				organizationId,
				req.params.groupId,
			);
			if (!group) return res.status(404).json({ error: 'Group not found' });

			if (parsed.data.addEmails.length) {
				const registered = await userRepository.findStudentsByEmails(
					parsed.data.addEmails,
					organizationId,
				);
				if (registered.length !== parsed.data.addEmails.length) {
					return res.status(422).json({
						error: 'One or more selected students are not registered in this organization',
					});
				}
				group = await organizationGroupRepository.addMembers(
					organizationId,
					req.params.groupId,
					parsed.data.addEmails,
				);
			}
			if (parsed.data.removeEmails.length) {
				const membersToRemove = parsed.data.removeEmails.filter((email) =>
					group.members.includes(email),
				);
				if (membersToRemove.length) {
					group = await organizationGroupRepository.removeMembers(
						organizationId,
						req.params.groupId,
						membersToRemove,
					);
				}
			}
			if (!group) return res.status(404).json({ error: 'Group not found' });
			return res.status(200).json({ group: groupSummary(group) });
		} catch (error) {
			console.error('Failed to update organization group members', error);
			return res.status(500).json({ error: 'Internal server error' });
		}
	},
);

router.delete(
	'/groups/:groupId',
	verifyToken,
	requireRole('org_admin'),
	async (req, res) => {
		const organizationId = organizationGroupScope(req, res);
		if (!organizationId) return;
		try {
			const group = await organizationGroupRepository.remove(
				organizationId,
				req.params.groupId,
			);
			if (!group) return res.status(404).json({ error: 'Group not found' });
			return res.status(200).json({ message: 'Group deleted' });
		} catch (error) {
			console.error('Failed to delete organization group', error);
			return res.status(500).json({ error: 'Internal server error' });
		}
	},
);

router.post(
	'/students/verify',
	verifyToken,
	requireRole('admin', 'org_admin', 'org_manager', 'teacher'),
	async (req, res) => {
		const parsed = studentVerificationSchema.safeParse(req.body);
		if (!parsed.success) {
			return res.status(400).json({ error: parsed.error.message });
		}

		try {
			if (req.user.role !== 'admin' && !req.user.organizationId) {
				return res.status(403).json({ error: 'Organization scope is required' });
			}
			const students = await userRepository.findStudentsByEmails(
				parsed.data.studentEmails,
				req.user.role === 'admin'
					? parsed.data.organizationId
					: req.user.organizationId,
			);
			return res.status(200).json({
				registeredEmails: students.map(({ email }) => email),
			});
		} catch (error) {
			console.error('Failed to verify student emails', error);
			return res.status(500).json({ error: 'Internal server error' });
		}
	},
);

router.post('/teachers/resolve', async (req, res) => {
	if (req.get('x-internal-key') !== process.env.INTERNAL_API_KEY) {
		return res.status(401).json({ error: 'Unauthorized' });
	}
	const parsed = teacherResolutionSchema.safeParse(req.body);
	if (!parsed.success) {
		return res.status(400).json({ error: 'Invalid teacher emails' });
	}
	try {
		const users = await Promise.all(
			parsed.data.emails.map((email) => userRepository.findByEmail(email)),
		);
		return res.status(200).json({
			teachers: users
				.filter(
					(user) =>
						user &&
						['admin', 'teacher'].includes(user.role) &&
						user.organizationId === parsed.data.organizationId,
				)
				.map(({ email, name }) => ({ email, name })),
		});
	} catch (error) {
		console.error('Failed to resolve teacher names', error);
		return res.status(500).json({ error: 'Internal server error' });
	}
});

module.exports = router;
