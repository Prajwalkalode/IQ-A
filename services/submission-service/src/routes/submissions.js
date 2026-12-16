const express = require('express');
const { ZodError } = require('zod');
const submissionRepository = require('../repositories/submissionRepository');
const verifyToken = require('../middleware/verifyToken');
const requireRole = require('../middleware/requireRole');
const quizClient = require('../clients/quizClient');
const questionClient = require('../clients/questionClient');
const { gradeAnswers, percentage } = require('../services/submissionScoring');
const { normalize, validateSubmissionBody } = require('../services/submissionValidation');
const {
	mySubmissionResponse,
	quizReportResponse,
} = require('../services/submissionResponses');

const router = express.Router();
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

router.post('/', ...studentOnly, async (req, res) => {
	try {
		const body = req.body || {};
		const validationError = validateSubmissionBody(body);
		if (validationError) {
			return res.status(400).json({ error: validationError });
		}

		const quizId = normalize(body.quizId);
		const studentEmail = normalize(req.user.email);
		const existingSubmission = await submissionRepository.findByQuizAndStudent(
			quizId,
			studentEmail,
		);
		if (
			existingSubmission &&
			existingSubmission.organizationId === req.user.organizationId
		) {
			return res.status(409).json({ error: 'Already submitted' });
		}

		const assignment = await quizClient.getAssignment(
			quizId,
			studentEmail,
			req.user.organizationId,
		);
		if (!assignment) {
			return res.status(404).json({ error: 'Quiz not started' });
		}
		if (assignment.organizationId !== req.user.organizationId) {
			return res.status(404).json({ error: 'Quiz not started' });
		}
		if (assignment.status === 'completed') {
			return res.status(409).json({ error: 'Quiz already completed' });
		}

		const assignedIds = assignment.questionIds;
		const assignedIdSet = new Set(assignedIds);
		const offendingIds = body.answers
			.map(({ questionId }) => questionId)
			.filter((questionId) => !assignedIdSet.has(questionId));
		if (offendingIds.length) {
			return res.status(400).json({
				error: 'Answers include questions not assigned to this quiz',
				offendingIds,
			});
		}

		const answersById = new Map(
			body.answers.map(({ questionId, selectedIndex }) => [questionId, selectedIndex]),
		);
		const answerKey = await questionClient.getAnswers(
			assignedIds,
			assignment.organizationId,
		);
		const graded = gradeAnswers(assignedIds, answersById, answerKey);
		const { results, score, voided } = graded;

		const submissionData = {
			quizId,
			studentEmail,
			organizationId: assignment.organizationId,
			results,
			score,
			total: results.length,
			voided,
		};

		let submission;
		try {
			submission = await submissionRepository.create(submissionData);
		} catch (error) {
			if (
				error &&
				(error.name === 'ConditionalCheckFailedException' || error.code === 11000)
			) {
				return res.status(409).json({ error: 'Already submitted' });
			}
			throw error;
		}

		try {
			await quizClient.completeAssignment(
				quizId,
				studentEmail,
				assignment.organizationId,
			);
		} catch (error) {
			console.error('Failed to complete quiz assignment after submission', error);
		}

		const response = {
			message: 'Submitted',
			submittedAt: submission.submittedAt,
		};
		if (assignment.revealScore) {
			response.score = score;
			response.total = results.length;
			response.percentage = percentage(score, results.length);
		}

		return res.status(201).json(response);
	} catch (error) {
		return sendError(res, error, 'Failed to submit quiz answers');
	}
});

router.get('/quiz/:quizId/mine', ...studentOnly, async (req, res) => {
	try {
		const quizId = normalize(req.params.quizId);
		const studentEmail = normalize(req.user.email);
		const submission = await submissionRepository.findByQuizAndStudent(
			quizId,
			studentEmail,
		);
		if (!submission || submission.organizationId !== req.user.organizationId) {
			return res.status(404).json({ error: 'Submission not found' });
		}

		const assignment = await quizClient.getAssignment(
			quizId,
			studentEmail,
			req.user.organizationId,
		);
		return res.status(200).json(mySubmissionResponse(submission, assignment));
	} catch (error) {
		return sendError(res, error, 'Failed to retrieve student submission');
	}
});

router.get('/quiz/:quizId', ...quizManager, async (req, res) => {
	try {
		const quizId = normalize(req.params.quizId);
		const session = await quizClient.getSession(quizId);
		if (!session) {
			return res.status(404).json({ error: 'Quiz not found' });
		}
		if (
			req.user.role !== 'admin' &&
			session.organizationId !== req.user.organizationId
		) {
			return res.status(404).json({ error: 'Quiz not found' });
		}
		if (
			req.user.role === 'teacher' &&
			normalize(session.createdBy) !== normalize(req.user.email)
		) {
			return res.status(403).json({ error: 'Forbidden' });
		}

		const submissions = await submissionRepository.listByQuiz(
			quizId,
			session.organizationId,
		);
		return res.status(200).json(quizReportResponse(quizId, submissions));
	} catch (error) {
		return sendError(res, error, 'Failed to retrieve quiz submissions');
	}
});

module.exports = router;