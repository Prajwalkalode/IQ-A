const jwt = require('jsonwebtoken');
const {
	createHash,
	randomBytes,
	randomUUID,
	timingSafeEqual,
} = require('node:crypto');

const ACCESS_TOKEN_TTL_SECONDS = 60 * 60;
const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REFRESH_SECRET_PATTERN = /^[A-Za-z0-9_-]{43}$/;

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
	if (typeof refreshToken !== 'string') return null;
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
		{
			email: user.email,
			name: user.name,
			role: user.role,
			organizationId: user.organizationId,
			mustChangePassword: Boolean(user.mustChangePassword),
			jti: randomUUID(),
		},
		process.env.JWT_SECRET,
		{ expiresIn: ACCESS_TOKEN_TTL_SECONDS },
	);
}

async function createRefreshSession(refreshTokenRepository, email) {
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

module.exports = {
	ACCESS_TOKEN_TTL_SECONDS,
	createAccessToken,
	createRefreshCredential,
	createRefreshSession,
	hashesMatch,
	parseRefreshCredential,
};
