module.exports = function registerRoutes(router, context) {
	const {
		bcrypt,
		userRepository,
		refreshTokenRepository,
		organizationRepository,
		organizationSignupRepository,
		verifyTokenAllowingPasswordChange,
		ACCESS_TOKEN_TTL_SECONDS,
		createAccessToken,
		createRefreshCredential,
		createRefreshSession,
		hashesMatch,
		parseRefreshCredential,
		passwordCheckSchema,
		passwordResetSchema,
		passwordChangeSchema,
		organizationSignupSchema,
		isConditionalCheckFailed,
		isDuplicateEmailError,
	} = context;

	router.post('/organization-signup', async (req, res) => {
		const parsed = organizationSignupSchema.safeParse(req.body);
		if (!parsed.success) {
			return res.status(400).json({
				error: parsed.error.issues[0]?.message || 'Invalid organization signup',
			});
		}

		try {
			const { organizationId, organizationName, emailDomain, adminName, emailLocalPart, password } =
				parsed.data;
			const passwordHash = await bcrypt.hash(password, 10);
			await organizationSignupRepository.create({
				organizationId,
				organizationName,
				emailDomain,
				adminName,
				email: `${emailLocalPart}@${emailDomain}`,
				passwordHash,
			});
			return res.status(201).json({ message: 'Organization signup successful' });
		} catch (error) {
			if (error.code === 'ORGANIZATION_SIGNUP_EMAIL_TAKEN') {
				return res.status(409).json({ error: 'Email already exists' });
			}
			if (error.code === 'ORGANIZATION_SIGNUP_CONFLICT' || isDuplicateEmailError(error)) {
				return res.status(409).json({
					error: 'Organization ID or email domain is already assigned',
				});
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
			const refreshToken = await createRefreshSession(refreshTokenRepository, user.email);

			return res.status(200).json({
				token,
				refreshToken,
				expiresIn: ACCESS_TOKEN_TTL_SECONDS,
			});
		} catch {
			return res.status(500).json({ error: 'Internal server error' });
		}
	});

	router.post('/password/check', async (req, res) => {
		const parsed = passwordCheckSchema.safeParse(req.body);
		if (!parsed.success) {
			return res.status(400).json({ error: 'A valid email is required' });
		}
		try {
			const user = await userRepository.findByEmail(parsed.data.email);
			return res.status(200).json({ exists: Boolean(user) });
		} catch {
			return res.status(500).json({ error: 'Internal server error' });
		}
	});

	router.post('/password/reset', async (req, res) => {
		const parsed = passwordResetSchema.safeParse(req.body);
		if (!parsed.success) {
			return res.status(400).json({ error: 'A valid email and 8-character password are required' });
		}
		try {
			const existing = await userRepository.findByEmail(parsed.data.email);
			if (!existing) {
				return res.status(404).json({ error: 'Account not found' });
			}
			const passwordHash = await bcrypt.hash(parsed.data.password, 10);
			const updated = await userRepository.updatePassword(parsed.data.email, passwordHash);
			if (!updated) {
				return res.status(404).json({ error: 'Account not found' });
			}
			return res.status(200).json({ message: 'Password updated' });
		} catch {
			return res.status(500).json({ error: 'Internal server error' });
		}
	});

	router.post('/password/change', verifyTokenAllowingPasswordChange, async (req, res) => {
		const parsed = passwordChangeSchema.safeParse(req.body);
		if (!parsed.success) {
			return res.status(400).json({ error: 'A current password and valid new password are required' });
		}
		try {
			const user = await userRepository.findByEmail(req.user.email);
			if (!user) {
				return res.status(404).json({ error: 'Account not found' });
			}
			const currentPasswordValid = await bcrypt.compare(
				parsed.data.currentPassword,
				user.passwordHash,
			);
			if (!currentPasswordValid) {
				return res.status(401).json({ error: 'Current password is incorrect' });
			}
			if (parsed.data.currentPassword === parsed.data.newPassword) {
				return res.status(400).json({ error: 'Choose a password different from your current password' });
			}
			const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
			const updated = await userRepository.updatePassword(
				user.email,
				passwordHash,
				false,
			);
			if (!updated) {
				return res.status(404).json({ error: 'Account not found' });
			}
			return res.status(200).json({
				token: createAccessToken(updated),
				mustChangePassword: false,
			});
		} catch (error) {
			console.error('Failed to change account password', error);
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

	router.get('/profile', verifyTokenAllowingPasswordChange, async (req, res) => {
		try {
			const user = await userRepository.findByEmail(req.user.email);
			if (!user) {
				return res.status(404).json({ error: 'User not found' });
			}

			const profile = {
				name: user.name,
				email: user.email,
				role: user.role,
				mustChangePassword: Boolean(user.mustChangePassword),
			};
			if (user.organizationId) {
				profile.organizationId = user.organizationId;
				const organization = await organizationRepository.findById(user.organizationId);
				if (organization?.emailDomain) {
					profile.emailDomain = organization.emailDomain;
				}
			}
			if (user.role === 'teacher' && user.gender) {
				profile.gender = user.gender;
			}
			return res.status(200).json(profile);
		} catch {
			return res.status(500).json({ error: 'Internal server error' });
		}
	});
};
