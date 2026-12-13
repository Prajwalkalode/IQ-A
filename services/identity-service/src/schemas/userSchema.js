const { z } = require('zod');

const teacherGenderSchema = z.enum(['male', 'female', 'other', 'prefer_not_to_say']);

const userSchema = z.object({
	email: z.string().min(1).toLowerCase(),
	passwordHash: z.string().min(1),
	name: z.string().min(1),
	role: z.enum(['admin', 'teacher', 'student']).default('student'),
	gender: teacherGenderSchema.optional(),
});

module.exports = { teacherGenderSchema, userSchema };
