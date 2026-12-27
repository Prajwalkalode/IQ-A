const { z } = require('zod');

const schemaBoolean = z.preprocess((value) => {
	if (value === true || value === false) {
		return value;
	}
	if (value === 1 || value === '1' || value === 'true' || value === 'yes') {
		return true;
	}
	if (value === 0 || value === '0' || value === 'false' || value === 'no') {
		return false;
	}
	return value;
}, z.boolean());

const quizSessionSchema = z.object({
	quizId: z
		.string()
		.trim()
		.toLowerCase()
		.min(3)
		.max(40)
		.refine(
			(value) => value !== 'internal' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value),
			'quizId must be a valid non-reserved quiz ID',
		),
	questionCount: z.coerce.number().int().min(1).max(100),
	revealScore: schemaBoolean.default(false),
	topic: z.string().trim().toLowerCase().optional(),
	questionIds: z
		.array(z.string().trim().toLowerCase().regex(/^[a-f\d]{24}$/i))
		.min(1)
		.max(100),
	createdBy: z.string().min(1),
	createdByName: z.string().trim().min(1).optional(),
	organizationId: z.string().trim().toLowerCase().min(1).optional(),
}).superRefine((session, context) => {
	if (session.questionIds.length !== session.questionCount) {
		context.addIssue({
			code: 'custom',
			path: ['questionIds'],
			message: 'questionIds must match questionCount',
		});
	}
	if (new Set(session.questionIds).size !== session.questionIds.length) {
		context.addIssue({
			code: 'custom',
			path: ['questionIds'],
			message: 'questionIds must be unique',
		});
	}
});

const quizSessionUpdateSchema = z.object({
	revealScore: schemaBoolean.optional(),
	isActive: schemaBoolean.optional(),
	questionIds: z
		.array(z.string().trim().toLowerCase().regex(/^[a-f\d]{24}$/i))
		.min(1)
		.max(100)
		.refine((ids) => new Set(ids).size === ids.length, 'questionIds must be unique')
		.optional(),
});

const quizAssignmentRequestSchema = z.object({
	studentEmails: z
		.array(z.string().trim().toLowerCase().email())
		.max(100)
		.refine((emails) => new Set(emails).size === emails.length, 'studentEmails must be unique')
		.optional(),
	groupIds: z
		.array(z.string().trim().min(1).max(80))
		.min(1)
		.max(100)
		.refine((ids) => new Set(ids).size === ids.length, 'groupIds must be unique')
		.optional(),
}).refine(
	({ studentEmails, groupIds }) =>
		Boolean(studentEmails?.length || groupIds?.length),
	'Select at least one student or group',
);

const quizAssignmentSchema = z.object({
	quizId: z.string().min(1).toLowerCase(),
	studentEmail: z.string().min(1).toLowerCase(),
	questionSnapshotVersion: z.number().int().nonnegative().default(0),
	answerKeyVersion: z.number().int().nonnegative().default(0),
	organizationId: z.string().trim().toLowerCase().min(1).optional(),
	assignedByEmail: z.string().min(1).toLowerCase().optional(),
	assignedByName: z.string().trim().min(1).optional(),
	questions: z
		.array(
			z.object({
				questionId: z.string().min(1),
				text: z.string().min(1),
				options: z.array(z.string()).min(1),
			}),
		)
		.min(1),
	status: z.enum(['assigned', 'completed']).default('assigned'),
	startedAt: z.coerce.date().optional(),
	completedAt: z.coerce.date().optional(),
});

module.exports = {
	quizAssignmentSchema,
	quizAssignmentRequestSchema,
	quizSessionSchema,
	quizSessionUpdateSchema,
};
