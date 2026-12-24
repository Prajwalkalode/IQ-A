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

const questionSchema = z.object({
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
}).superRefine((question, context) => {
	if (question.correctIndex < 0 || question.correctIndex >= question.options.length) {
		context.addIssue({
			code: 'custom',
			path: ['correctIndex'],
			message: 'correctIndex must be a valid index into options',
		});
	}
});

module.exports = { questionSchema, questionTagsSchema };
