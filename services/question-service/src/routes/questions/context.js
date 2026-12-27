const { ZodError } = require('zod');
const questionRepository = require('../../repositories/questionRepository');
const {
	questionImportInputSchema,
	questionImportSchema,
	questionSchema,
	questionTagsSchema,
} = require('../../schemas/questionSchema');
const internalOnly = require('../../middleware/internalOnly');
const requireRole = require('../../middleware/requireRole');
const verifyToken = require('../../middleware/verifyToken');

function requireOrganizationScopeForAdmins(req, res, next) {
	if (req.user.role === 'org_admin' && !req.user.organizationId) {
		return res.status(403).json({ error: 'Organization scope is required' });
	}
	return next();
}

const questionManager = [
	verifyToken,
	requireRole('org_admin', 'teacher'),
	requireOrganizationScopeForAdmins,
];
const questionIdPattern = /^[a-f\d]{24}$/i;

function isQuestionId(value) {
	return typeof value === 'string' && questionIdPattern.test(value);
}

function parsePositiveInteger(value) {
	if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
		return null;
	}

	const parsed = Number(value);
	return Number.isSafeInteger(parsed) ? parsed : null;
}

function internalOrganizationId(scope) {
	if (scope === 'global') return null;
	return typeof scope === 'string' && scope.trim()
		? scope.trim().toLowerCase()
		: undefined;
}

function userOrganizationScope(user) {
	if (user.role === 'admin') return undefined;
	return user.organizationId || null;
}

function normalizedEmail(email) {
	return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function requestTags(value) {
	if (value === undefined) return [];
	return Array.isArray(value) ? value : [value];
}

module.exports = {
	ZodError,
	questionRepository,
	questionImportInputSchema,
	questionImportSchema,
	questionSchema,
	questionTagsSchema,
	internalOnly,
	requireRole,
	verifyToken,
	requireOrganizationScopeForAdmins,
	questionManager,
	isQuestionId,
	parsePositiveInteger,
	internalOrganizationId,
	userOrganizationScope,
	normalizedEmail,
	requestTags,
};
