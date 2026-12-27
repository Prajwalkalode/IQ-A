const { ZodError } = require('zod');
const submissionRepository = require('../../repositories/submissionRepository');
const verifyToken = require('../../middleware/verifyToken');
const requireRole = require('../../middleware/requireRole');
const quizClient = require('../../clients/quizClient');
const questionClient = require('../../clients/questionClient');
const { gradeAnswers, percentage } = require('../../services/submissionScoring');
const { normalize, validateSubmissionBody } = require('../../services/submissionValidation');
const {
	mySubmissionResponse,
	quizReportResponse,
} = require('../../services/submissionResponses');

const studentOnly = [verifyToken, requireRole('student')];

function requireOrganizationScopeForAdmins(req, res, next) {
	if (req.user.role === 'org_admin' && !req.user.organizationId) {
		return res.status(403).json({ error: 'Organization scope is required' });
	}
	return next();
}

const quizManager = [
	verifyToken,
	requireRole('admin', 'org_admin', 'teacher'),
	requireOrganizationScopeForAdmins,
];

function sendError(res, error, context) {
	if (error && error.upstream) {
		return res.status(502).json({ error: 'Upstream service unavailable' });
	}
	if (error instanceof ZodError) {
		return res.status(400).json({ error: error.message });
	}

	console.error(context, error);
	return res.status(500).json({ error: 'Internal server error' });
}

module.exports = {
	ZodError,
	submissionRepository,
	verifyToken,
	requireRole,
	quizClient,
	questionClient,
	gradeAnswers,
	percentage,
	normalize,
	validateSubmissionBody,
	mySubmissionResponse,
	quizReportResponse,
	studentOnly,
	quizManager,
	sendError,
};
