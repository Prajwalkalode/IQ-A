const { z } = require('zod');

const organizationGroupSchema = z.object({
	organizationId: z.string().trim().toLowerCase().min(1).max(40),
	groupId: z.string().trim().toLowerCase().min(1).max(80),
	name: z.string().trim().min(1).max(80),
	createdBy: z.string().trim().email().toLowerCase(),
});

module.exports = { organizationGroupSchema };
