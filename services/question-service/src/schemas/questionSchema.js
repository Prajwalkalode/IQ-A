const { z } = require('zod');

const questionTagSchema = z
	.string()
	.trim()
	.toLowerCase()
	.transform((tag) => tag.replace(/\s+/g, ' '))
	.pipe(
		z
			.string()
			.min(1)
			.max(40)
			.regex(/^[a-z0-9][a-z0-9 _.+#-]*$/, 'Tags may use letters, numbers, spaces, and _ . + # -'),
	);

const questionTagsSchema = z
	.array(questionTagSchema)
	.max(10)
	.refine((tags) => new Set(tags).size === tags.length, 'Tags must be unique');

const questionFields = {
	text: z.string().trim().min(1),
	options: z
		.array(z.string().trim().min(1, 'Options must not be empty'))
		.min(2, 'A question must have between 2 and 6 options')
		.max(6, 'A question must have between 2 and 6 options'),
	correctIndex: z.preprocess(
		(value) => (typeof value === 'string' && value.trim() ? Number(value) : value),
		z.number().int(),
	),
	topic: z.string().trim().toLowerCase().optional(),
	tags: questionTagsSchema.default([]),
	createdBy: z.string().min(1),
	createdByName: z.string().trim().min(1).optional(),
	organizationId: z.string().trim().toLowerCase().min(1).optional(),
};

function validateCorrectIndex(question, context) {
	if (question.correctIndex < 0 || question.correctIndex >= question.options.length) {
		context.addIssue({
			code: 'custom',
			path: ['correctIndex'],
			message: 'correctIndex must be a valid index into options',
		});
	}
}

const questionSchema = z.object(questionFields).superRefine(validateCorrectIndex);

const questionImportInputSchema = z.object({
	text: questionFields.text,
	options: z.array(z.string().trim().min(1, 'Options must not be empty')).length(4),
	correctIndex: z.number().int().min(0).max(3),
	tags: questionTagsSchema.default([]),
});

const questionImportSchema = questionImportInputSchema.extend({
	topic: z.string().trim().toLowerCase().min(1).max(100),
	createdBy: questionFields.createdBy,
	createdByName: questionFields.createdByName,
	organizationId: questionFields.organizationId,
});
const questionImportBatchSchema = z
	.array(questionImportSchema)
	.min(1)
	.max(100)
	.superRefine((questions, context) => {
		questions.forEach((question, index) => {
			if (Buffer.byteLength(JSON.stringify(question), 'utf8') > 350_000) {
				context.addIssue({
					code: 'custom',
					path: [index, 'text'],
					message: 'A question must be smaller than 350 KB to import.',
				});
			}
		});
	});

module.exports = {
	questionImportBatchSchema,
	questionImportInputSchema,
	questionImportSchema,
	questionSchema,
	questionTagsSchema,
};
