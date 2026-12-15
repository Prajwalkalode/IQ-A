const { z } = require('zod');

const organizationCreateSchema = z.object({
	organizationId: z
		.string()
		.trim()
		.toLowerCase()
		.min(3)
		.max(40)
		.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
	name: z.string().trim().min(1).max(100),
	status: z.enum(['active', 'inactive']).default('active'),
});

const organizationUpdateSchema = z.object({
	name: z.string().trim().min(1).max(100).optional(),
	status: z.enum(['active', 'inactive']).optional(),
}).refine(
	(value) => Object.keys(value).length > 0,
	'At least one organization field is required',
);

module.exports = {
	organizationCreateSchema,
	organizationUpdateSchema,
};
