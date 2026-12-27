const bcrypt = require('bcrypt');
const { z } = require('zod');

const userRepository = require('../../repositories/userRepository');
const refreshTokenRepository = require('../../repositories/refreshTokenRepository');
const organizationRepository = require('../../repositories/organizationRepository');
const organizationSignupRepository = require('../../repositories/organizationSignupRepository');
const organizationGroupRepository = require('../../repositories/organizationGroupRepository');
const { teacherGenderSchema } = require('../../schemas/userSchema');
const {
	organizationCreateSchema,
	organizationUpdateSchema,
} = require('../../schemas/organizationSchema');
const {
	verifyToken,
	verifyTokenAllowingPasswordChange,
} = require('../../middleware/verifyToken');
const requireRole = require('../../middleware/requireRole');
const {
	ACCESS_TOKEN_TTL_SECONDS,
	createAccessToken,
	createRefreshCredential,
	createRefreshSession,
	hashesMatch,
	parseRefreshCredential,
} = require('../../services/authCredentials');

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

module.exports = {
	bcrypt,
	userRepository,
	refreshTokenRepository,
	organizationRepository,
	organizationSignupRepository,
	organizationGroupRepository,
	teacherGenderSchema,
	organizationCreateSchema,
	organizationUpdateSchema,
	verifyToken,
	verifyTokenAllowingPasswordChange,
	requireRole,
	ACCESS_TOKEN_TTL_SECONDS,
	createAccessToken,
	createRefreshCredential,
	createRefreshSession,
	hashesMatch,
	parseRefreshCredential,
	studentVerificationSchema,
	teacherResolutionSchema,
	passwordCheckSchema,
	organizationAccountEmailAvailabilitySchema,
	passwordResetSchema,
	passwordChangeSchema,
	organizationAccountSchema,
	organizationStudentSchema,
	orgAdminUpdateSchema,
	organizationAccountUpdateSchema,
	organizationNameUpdateSchema,
	organizationGroupCreateSchema,
	organizationGroupMembersSchema,
	organizationGroupIdsSchema,
	organizationAccountRoles,
	organizationManagerAccountRoles,
	organizationGroupRoles,
	organizationGroupScope,
	groupSummary,
	organizationSignupSchema,
	isConditionalCheckFailed,
	createUser,
	isDuplicateEmailError,
	emailMatchesOrganization,
	findAccountOrganization,
};
