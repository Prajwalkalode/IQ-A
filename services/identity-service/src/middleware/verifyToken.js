const jwt = require('jsonwebtoken');

function verifyTokenAllowingPasswordChange(req, res, next) {
	const authorization = req.get('Authorization');
	const [scheme, token] = authorization ? authorization.split(' ') : [];

	if (scheme !== 'Bearer' || !token) {
		return res.status(401).json({ error: 'Unauthorized' });
	}

	try {
		req.user = jwt.verify(token, process.env.JWT_SECRET);
		return next();
	} catch {
		return res.status(401).json({ error: 'Unauthorized' });
	}
}

function verifyToken(req, res, next) {
	return verifyTokenAllowingPasswordChange(req, res, () => {
		if (req.user.mustChangePassword) {
			return res.status(403).json({ error: 'Password change required' });
		}
		return next();
	});
}

module.exports = { verifyToken, verifyTokenAllowingPasswordChange };
