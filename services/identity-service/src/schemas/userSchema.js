const { z } = require('zod');

const teacherGenderSchema = z.enum(['male', 'female', 'other', 'prefer_not_to_say']);

const roleSchema = z.enum([
	'admin',
	'org_admin',
	'org_manager',
	'teacher',
	'student',
]);

const userSchema = z.object({
	email: z.string().min(1).toLowerCase(),
	passwordHash: z.string().min(1),
	name: z.string().min(1),
	role: roleSchema.default('student'),
	organizationId: z.string().trim().min(1).optional(),
	gender: teacherGenderSchema.optional(),
	mustChangePassword: z.boolean().optional(),
});

module.exports = { roleSchema, teacherGenderSchema, userSchema };
