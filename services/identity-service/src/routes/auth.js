const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { createHash, randomBytes, randomUUID, timingSafeEqual } = require('node:crypto');
const { z } = require('zod');

const userRepository = require('../repositories/userRepository');
const refreshTokenRepository = require('../repositories/refreshTokenRepository');
const { teacherGenderSchema } = require('../schemas/userSchema');
const verifyToken = require('../middleware/verifyToken');
const requireRole = require('../middleware/requireRole');

const router = express.Router();
const ACCESS_TOKEN_TTL_SECONDS = 60 * 60;
const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REFRESH_SECRET_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const studentVerificationSchema = z.object({
	studentEmails: z
		.array(z.string().trim().email().toLowerCase())
		.min(1)
		.max(100)
		.refine((emails) => new Set(emails).size === emails.length),
});

const teacherResolutionSchema = z.object({
	emails: z
		.array(z.string().trim().email().toLowerCase())
		.min(1)
		.max(100),
});

function hashRefreshToken(refreshToken) {
	return createHash('sha256').update(refreshToken).digest('hex');
}

function createRefreshCredential(sessionId = randomUUID()) {
	const refreshToken = `${sessionId}.${randomBytes(32).toString('base64url')}`;
	return {
		refreshToken,
		sessionId,
		tokenHash: hashRefreshToken(refreshToken),
	};
}

function parseRefreshCredential(refreshToken) {
	if (typeof refreshToken !== 'string') {
		return null;
	}

	const [sessionId, secret, ...extra] = refreshToken.split('.');
	if (
		extra.length > 0 ||
		!UUID_PATTERN.test(sessionId || '') ||
		!REFRESH_SECRET_PATTERN.test(secret || '')
	) {
		return null;
	}
	return { sessionId, tokenHash: hashRefreshToken(refreshToken) };
}

function hashesMatch(left, right) {
	const leftBuffer = Buffer.from(left || '', 'hex');
	const rightBuffer = Buffer.from(right || '', 'hex');
	return (
		leftBuffer.length === 32 &&
		rightBuffer.length === 32 &&
		timingSafeEqual(leftBuffer, rightBuffer)
	);
}

function createAccessToken(user) {
	return jwt.sign(
		{ email: user.email, name: user.name, role: user.role, jti: randomUUID() },
		process.env.JWT_SECRET,
		{ expiresIn: ACCESS_TOKEN_TTL_SECONDS },
	);
}

async function createRefreshSession(email) {
	const now = new Date();
	const expiresAt = Math.floor(now.getTime() / 1000) + REFRESH_TOKEN_TTL_SECONDS;
	const credential = createRefreshCredential();

	await refreshTokenRepository.create({
		sessionId: credential.sessionId,
		tokenHash: credential.tokenHash,
		email,
		expiresAt,
		createdAt: now.toISOString(),
		updatedAt: now.toISOString(),
	});

	return credential.refreshToken;
}

function isConditionalCheckFailed(error) {
	return error && error.name === 'ConditionalCheckFailedException';
}

async function createUser({ email, password, name, role, gender }) {
	const passwordHash = await bcrypt.hash(password, 10);
	return userRepository.create({ email, passwordHash, name, role, gender });
}

function isDuplicateEmailError(error) {
	return (
		error &&
		(error.name === 'ConditionalCheckFailedException' || error.code === 11000)
	);
}

router.post('/signup', async (req, res) => {
	const { email, password, name } = req.body;

	if (!email || !password || !name) {
		return res.status(400).json({ error: 'Email, password, and name are required' });
	}

	try {
		await createUser({ email, password, name, role: 'student' });
		return res.status(201).json({ message: 'Signup successful' });
	} catch (error) {
		if (isDuplicateEmailError(error)) {
			return res.status(409).json({ error: 'Email already exists' });
		}

		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.post('/login', async (req, res) => {
	const { email, password } = req.body;

	if (!email || !password) {
		return res.status(401).json({ error: 'Invalid credentials' });
	}

	try {
		const user = await userRepository.findByEmail(email);
		const validPassword = user ? await bcrypt.compare(password, user.passwordHash) : false;

		if (!validPassword) {
			return res.status(401).json({ error: 'Invalid credentials' });
		}

		if (!process.env.JWT_SECRET) {
			return res.status(500).json({ error: 'Internal server error' });
		}

		const token = createAccessToken(user);
		const refreshToken = await createRefreshSession(user.email);

		return res.status(200).json({
			token,
			refreshToken,
			expiresIn: ACCESS_TOKEN_TTL_SECONDS,
		});
	} catch {
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.post('/refresh', async (req, res) => {
	const credential = parseRefreshCredential(req.body?.refreshToken);
	if (!credential) {
		return res.status(401).json({ error: 'Invalid refresh token' });
	}

	if (!process.env.JWT_SECRET) {
		return res.status(500).json({ error: 'Internal server error' });
	}

	try {
		const session = await refreshTokenRepository.findBySessionId(credential.sessionId);
		const now = Math.floor(Date.now() / 1000);
		if (
			!session ||
			session.expiresAt <= now ||
			!hashesMatch(session.tokenHash, credential.tokenHash)
		) {
			return res.status(401).json({ error: 'Invalid refresh token' });
		}

		const user = await userRepository.findByEmail(session.email);
		if (!user) {
			await refreshTokenRepository.revoke(credential);
			return res.status(401).json({ error: 'Invalid refresh token' });
		}

		const nextCredential = createRefreshCredential(credential.sessionId);
		const accessToken = createAccessToken(user);
		const updatedAt = new Date().toISOString();
		await refreshTokenRepository.rotate({
			sessionId: credential.sessionId,
			currentTokenHash: credential.tokenHash,
			nextTokenHash: nextCredential.tokenHash,
			now,
			updatedAt,
		});

		return res.status(200).json({
			token: accessToken,
			refreshToken: nextCredential.refreshToken,
			expiresIn: ACCESS_TOKEN_TTL_SECONDS,
		});
	} catch (error) {
		if (isConditionalCheckFailed(error)) {
			return res.status(401).json({ error: 'Invalid refresh token' });
		}
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.post('/logout', async (req, res) => {
	const credential = parseRefreshCredential(req.body?.refreshToken);
	if (!credential) {
		return res.status(204).end();
	}

	try {
		await refreshTokenRepository.revoke(credential);
		return res.status(204).end();
	} catch (error) {
		if (isConditionalCheckFailed(error)) {
			return res.status(204).end();
		}
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.post('/teachers', verifyToken, requireRole('admin'), async (req, res) => {
	const { email, password, name, gender } = req.body;

	if (!email || !password || !name) {
		return res.status(400).json({ error: 'Email, password, and name are required' });
	}

	const parsedGender = teacherGenderSchema.safeParse(gender);
	if (!parsedGender.success) {
		return res.status(400).json({
			error: 'Gender must be male, female, other, or prefer_not_to_say',
		});
	}

	try {
		await createUser({
			email,
			password,
			name,
			role: 'teacher',
			gender: parsedGender.data,
		});
		return res.status(201).json({ message: 'Teacher account created' });
	} catch (error) {
		if (isDuplicateEmailError(error)) {
			return res.status(409).json({ error: 'Email already exists' });
		}

		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.get('/me', verifyToken, (req, res) => {
	return res.status(200).json({ email: req.user.email, role: req.user.role });
});

router.get('/profile', verifyToken, async (req, res) => {
	try {
		const user = await userRepository.findByEmail(req.user.email);
		if (!user) {
			return res.status(404).json({ error: 'User not found' });
		}

		const profile = {
			name: user.name,
			email: user.email,
			role: user.role,
		};
		if (user.role === 'teacher' && user.gender) {
			profile.gender = user.gender;
		}
		return res.status(200).json(profile);
	} catch {
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.get('/students', verifyToken, requireRole('admin', 'teacher'), async (_req, res) => {
	try {
		return res.status(200).json({ students: await userRepository.listStudents() });
	} catch (error) {
		console.error('Failed to list students', error);
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.post(
	'/students/verify',
	verifyToken,
	requireRole('admin', 'teacher'),
	async (req, res) => {
		const parsed = studentVerificationSchema.safeParse(req.body);
		if (!parsed.success) {
			return res.status(400).json({ error: parsed.error.message });
		}

		try {
			const students = await userRepository.findStudentsByEmails(
				parsed.data.studentEmails,
			);
			return res.status(200).json({
				registeredEmails: students.map(({ email }) => email),
			});
		} catch (error) {
			console.error('Failed to verify student emails', error);
			return res.status(500).json({ error: 'Internal server error' });
		}
	},
);

router.post('/teachers/resolve', async (req, res) => {
	if (req.get('x-internal-key') !== process.env.INTERNAL_API_KEY) {
		return res.status(401).json({ error: 'Unauthorized' });
	}
	const parsed = teacherResolutionSchema.safeParse(req.body);
	if (!parsed.success) {
		return res.status(400).json({ error: 'Invalid teacher emails' });
	}
	try {
		const users = await Promise.all(
			parsed.data.emails.map((email) => userRepository.findByEmail(email)),
		);
		return res.status(200).json({
			teachers: users
				.filter((user) => user && ['admin', 'teacher'].includes(user.role))
				.map(({ email, name }) => ({ email, name })),
		});
	} catch (error) {
		console.error('Failed to resolve teacher names', error);
		return res.status(500).json({ error: 'Internal server error' });
	}
});

module.exports = router;
