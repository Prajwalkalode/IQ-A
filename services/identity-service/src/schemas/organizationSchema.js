const { z } = require('zod');

const emailDomainSchema = z.preprocess(
	(value) =>
		typeof value === 'string'
			? value.trim().replace(/^@/, '').toLowerCase()
			: value,
	z
		.string()
		.min(3)
		.max(253)
		.regex(
			/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/,
			'Enter a valid email domain',
		),
);

const organizationCreateSchema = z.object({
	organizationId: z
		.string()
		.trim()
		.toLowerCase()
		.min(3)
		.max(40)
		.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
	name: z.string().trim().min(1).max(100),
	emailDomain: emailDomainSchema,
	status: z.enum(['active', 'inactive']).default('active'),
});

const organizationUpdateSchema = z.object({
	name: z.string().trim().min(1).max(100).optional(),
	status: z.enum(['active', 'inactive']).optional(),
	emailDomain: emailDomainSchema.optional(),
}).refine(
	(value) => Object.keys(value).length > 0,
	'At least one organization field is required',
);

module.exports = {
	emailDomainSchema,
	organizationCreateSchema,
	organizationUpdateSchema,
};
