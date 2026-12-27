const quizAssignmentRepository = require('../../repositories/quizAssignmentRepository');
const quizSessionRepository = require('../../repositories/quizSessionRepository');
const {
	quizAssignmentSchema,
	quizAssignmentRequestSchema,
	quizSessionSchema,
	quizSessionUpdateSchema,
} = require('../../schemas/quizSchemas');
const internalOnly = require('../../middleware/internalOnly');
const requireRole = require('../../middleware/requireRole');
const verifyToken = require('../../middleware/verifyToken');
const {
	getAnswersByIds,
	getQuestionsByIds,
} = require('../../clients/questionClient');
const identityClient = require('../../clients/identityClient');
const answerKeyCrypto = require('../../services/answerKeyCrypto');
const {
	assignmentListResponse,
	assignmentResponse,
	isDuplicateKeyError,
	isValidationError,
	normalize,
	questionSnapshots,
	quizSessionResponse,
	sendRouteError,
} = require('../../services/quizPresentation');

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
const studentOnly = [verifyToken, requireRole('student')];

function userCanAccessOrganization(user, organizationId) {
	if (user.role === 'admin') return true;
	if (user.role === 'org_admin') {
		return Boolean(user.organizationId) && user.organizationId === organizationId;
	}
	return user.organizationId
		? user.organizationId === organizationId
		: !organizationId;
}

function userCanManageSession(user, session) {
	if (!userCanAccessOrganization(user, session.organizationId)) return false;
	return user.role !== 'teacher' || session.createdBy === user.email;
}

function teacherDoesNotOwnSession(user, session) {
	return user.role === 'teacher' && session.createdBy !== user.email;
}

function snapshotVersion(session) {
	return session.questionSnapshotVersion || 0;
}

function assignmentSnapshotVersion(assignment) {
	return assignment.questionSnapshotVersion || 0;
}

function assignmentAnswerKeyVersion(assignment) {
	return assignment.answerKeyVersion || 0;
}

async function snapshotsForSession(session) {
	if (Array.isArray(session.questionSnapshots)) {
		return session.questionSnapshots;
	}
	if (Array.isArray(session.questionIds)) {
		const questions = await getQuestionsByIds(
			session.questionIds,
			session.organizationId,
		);
		if (questions.length === session.questionCount) {
			return questionSnapshots(questions);
		}
	}
	throw new Error(`Quiz ${session.quizId} has no recoverable question snapshot`);
}

async function synchronizeAssignmentSnapshot(assignment, session) {
	const version = snapshotVersion(session);
	const answerKeyVersion = session.answerKeyVersion || 0;
	const needsQuestionUpdate = assignmentSnapshotVersion(assignment) < version;
	const needsAnswerKeyUpdate =
		assignmentAnswerKeyVersion(assignment) < answerKeyVersion;
	if (!needsQuestionUpdate && !needsAnswerKeyUpdate) {
		return assignment;
	}

	const snapshots = needsQuestionUpdate
		? await snapshotsForSession(session)
		: assignment.questions;
	const updated = await quizAssignmentRepository.updateQuestions(
		assignment.quizId,
		assignment.studentEmail,
		snapshots,
		version,
		answerKeyVersion,
	);
	if (updated) {
		return updated;
	}

	const current = await quizAssignmentRepository.findByQuizAndStudent(
		assignment.quizId,
		assignment.studentEmail,
	);
	if (
		!current ||
		assignmentSnapshotVersion(current) < version ||
		assignmentAnswerKeyVersion(current) < answerKeyVersion
	) {
		throw new Error(
			`Failed to synchronize question snapshot for ${assignment.quizId}/${assignment.studentEmail}`,
		);
	}
	return current;
}

async function reconcileQuizSnapshots(quizId, initialSession) {
	let session = initialSession;
	for (let attempt = 0; attempt < 3; attempt += 1) {
		const version = snapshotVersion(session);
		const assignments = await quizAssignmentRepository.listByQuiz(quizId);
		for (const assignment of assignments) {
			if (assignmentSnapshotVersion(assignment) < version) {
				await synchronizeAssignmentSnapshot(assignment, session);
			}
		}

		if ((session.questionSnapshotsSyncedVersion || 0) >= version) {
			return session;
		}
		const synchronized = await quizSessionRepository.markQuestionSnapshotSynced(
			quizId,
			version,
		);
		if (synchronized) {
			return synchronized;
		}
		session = await quizSessionRepository.findByQuizId(quizId);
		if (!session) {
			throw new Error(`Quiz ${quizId} was deleted during snapshot reconciliation`);
		}
	}
	throw new Error(`Quiz ${quizId} changed repeatedly during snapshot reconciliation`);
}

function requestedOrganizationScope(query) {
	return typeof query.organizationId === 'string' && query.organizationId.trim()
		? normalize(query.organizationId)
		: undefined;
}

module.exports = {
	quizAssignmentRepository,
	quizSessionRepository,
	quizAssignmentSchema,
	quizAssignmentRequestSchema,
	quizSessionSchema,
	quizSessionUpdateSchema,
	internalOnly,
	requireRole,
	verifyToken,
	getAnswersByIds,
	getQuestionsByIds,
	createEncryptedAnswerKey: answerKeyCrypto.createEncryptedAnswerKey,
	identityClient,
	assignmentListResponse,
	assignmentResponse,
	isDuplicateKeyError,
	isValidationError,
	normalize,
	questionSnapshots,
	quizSessionResponse,
	sendRouteError,
	requireOrganizationScopeForAdmins,
	quizManager,
	studentOnly,
	userCanAccessOrganization,
	userCanManageSession,
	teacherDoesNotOwnSession,
	snapshotVersion,
	assignmentSnapshotVersion,
	assignmentAnswerKeyVersion,
	snapshotsForSession,
	synchronizeAssignmentSnapshot,
	reconcileQuizSnapshots,
	requestedOrganizationScope,
};
