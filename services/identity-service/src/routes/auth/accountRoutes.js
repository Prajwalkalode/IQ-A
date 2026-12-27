module.exports = function registerRoutes(router, context) {
	const {
		bcrypt,
		userRepository,
		verifyToken,
		requireRole,
		organizationAccountEmailAvailabilitySchema,
		organizationAccountSchema,
		organizationStudentSchema,
		organizationAccountUpdateSchema,
		organizationAccountRoles,
		organizationManagerAccountRoles,
		createUser,
		isDuplicateEmailError,
		emailMatchesOrganization,
		findAccountOrganization,
	} = context;

	router.post('/teachers', verifyToken, requireRole('admin', 'org_admin', 'org_manager'), async (req, res) => {
		const parsed = organizationAccountSchema.safeParse(req.body);
		if (!parsed.success) {
			return res.status(400).json({ error: 'Valid teacher details are required' });
		}
		if (!parsed.data.gender) {
			return res.status(400).json({
				error: 'Gender must be male, female, other, or prefer_not_to_say',
			});
		}

		try {
			const organizationId =
				req.user.role === 'admin'
					? parsed.data.organizationId
					: req.user.organizationId;
			if (req.user.role !== 'admin' && !organizationId) {
				return res.status(403).json({ error: 'Organization scope is required' });
			}
			if (organizationId) {
				const organization = await findAccountOrganization(res, organizationId);
				if (!organization) return;
				if (!emailMatchesOrganization(parsed.data.email, organization)) {
					return res.status(400).json({ error: 'Email must use the organization domain' });
				}
			}
			await createUser({
				email: parsed.data.email,
				password: parsed.data.password,
				name: parsed.data.name,
				role: 'teacher',
				gender: parsed.data.gender,
				organizationId,
			});
			return res.status(201).json({ message: 'Teacher account created' });
		} catch (error) {
			if (isDuplicateEmailError(error)) {
				return res.status(409).json({ error: 'Email already exists' });
			}

			return res.status(500).json({ error: 'Internal server error' });
		}
	});

	router.post('/students', verifyToken, requireRole('admin', 'org_admin', 'org_manager'), async (req, res) => {
		const parsed = organizationStudentSchema.safeParse(req.body);
		if (!parsed.success) {
			return res.status(400).json({ error: 'Valid student details are required' });
		}
		const organizationId =
			req.user.role === 'admin'
				? parsed.data.organizationId
				: req.user.organizationId;
		if (!organizationId) {
			if (req.user.role === 'admin') {
				return res.status(400).json({ error: 'organizationId is required' });
			}
			return res.status(403).json({ error: 'Organization scope is required' });
		}
		try {
			const organization = await findAccountOrganization(res, organizationId);
			if (!organization) return;
			if (!emailMatchesOrganization(parsed.data.email, organization)) {
				return res.status(400).json({ error: 'Email must use the organization domain' });
			}
			await createUser({
				email: parsed.data.email,
				password: parsed.data.password,
				name: parsed.data.name,
				role: 'student',
				organizationId,
			});
			return res.status(201).json({ message: 'Student account created' });
		} catch (error) {
			if (isDuplicateEmailError(error)) {
				return res.status(409).json({ error: 'Email already exists' });
			}
			return res.status(500).json({ error: 'Internal server error' });
		}
	});

	router.get(
		'/organization/accounts/:role/email-availability',
		verifyToken,
		requireRole('org_admin', 'org_manager'),
		async (req, res) => {
			if (!req.user.organizationId) {
				return res.status(403).json({ error: 'Organization scope is required' });
			}
			const role = req.params.role;
			if (!organizationAccountRoles.includes(role)) {
				return res.status(400).json({ error: 'Invalid organization account role' });
			}
			const allowedRoles =
				req.user.role === 'org_manager'
					? organizationManagerAccountRoles
					: organizationAccountRoles;
			if (!allowedRoles.includes(role)) {
				return res.status(403).json({ error: 'This account type cannot be managed here' });
			}
			const parsed = organizationAccountEmailAvailabilitySchema.safeParse(req.query);
			if (!parsed.success) {
				return res.status(400).json({ error: 'A valid email is required' });
			}
			try {
				const organization = await findAccountOrganization(
					res,
					req.user.organizationId,
				);
				if (!organization) return;
				if (!emailMatchesOrganization(parsed.data.email, organization)) {
					return res.status(400).json({ error: 'Email must use the organization domain' });
				}
				const existing = await userRepository.findByEmail(parsed.data.email);
				return res.status(200).json({ available: !existing });
			} catch (error) {
				console.error('Failed to check organization account email availability', error);
				return res.status(500).json({ error: 'Internal server error' });
			}
		},
	);

	router.get(
		'/organization/accounts/:role',
		verifyToken,
		requireRole('org_admin', 'org_manager'),
		async (req, res) => {
			if (!req.user.organizationId) {
				return res.status(403).json({ error: 'Organization scope is required' });
			}
			const role = req.params.role;
			if (role !== 'all' && !organizationAccountRoles.includes(role)) {
				return res.status(400).json({ error: 'Invalid organization account role' });
			}
			const allowedRoles =
				req.user.role === 'org_manager'
					? organizationManagerAccountRoles
					: organizationAccountRoles;
			if (role !== 'all' && !allowedRoles.includes(role)) {
				return res.status(403).json({ error: 'This account type cannot be managed here' });
			}
			try {
				const accounts = await userRepository.listOrganizationAccounts(
					req.user.organizationId,
					role === 'all' ? undefined : role,
					allowedRoles,
				);
				return res.status(200).json({ accounts });
			} catch (error) {
				console.error('Failed to list organization accounts', error);
				return res.status(500).json({ error: 'Internal server error' });
			}
		},
	);

	router.patch(
		'/organization/accounts/:role/:email',
		verifyToken,
		requireRole('org_admin', 'org_manager'),
		async (req, res) => {
			if (!req.user.organizationId) {
				return res.status(403).json({ error: 'Organization scope is required' });
			}
			const role = req.params.role;
			if (!organizationAccountRoles.includes(role)) {
				return res.status(400).json({ error: 'Invalid organization account role' });
			}
			if (
				req.user.role === 'org_manager' &&
				!organizationManagerAccountRoles.includes(role)
			) {
				return res.status(403).json({ error: 'This account type cannot be managed here' });
			}
			const parsed = organizationAccountUpdateSchema.safeParse(req.body);
			if (!parsed.success) {
				return res.status(400).json({
					error: parsed.error.issues[0]?.message || 'Invalid account update',
				});
			}
			if (parsed.data.gender && role !== 'teacher') {
				return res.status(400).json({ error: 'Gender can only be updated for teachers' });
			}
			try {
				const updates = {};
				if (parsed.data.name) updates.name = parsed.data.name;
				if (parsed.data.gender) updates.gender = parsed.data.gender;
				if (parsed.data.password) {
					updates.passwordHash = await bcrypt.hash(parsed.data.password, 10);
					updates.mustChangePassword = true;
				}
				const updated = await userRepository.updateOrganizationAccount(
					req.params.email,
					req.user.organizationId,
					role,
					updates,
				);
				if (!updated) {
					return res.status(404).json({ error: 'Organization account not found' });
				}
				return res.status(200).json({
					email: updated.email,
					name: updated.name,
					role: updated.role,
					...(updated.gender ? { gender: updated.gender } : {}),
					organizationId: updated.organizationId,
				});
			} catch (error) {
				console.error('Failed to update organization account', error);
				return res.status(500).json({ error: 'Internal server error' });
			}
		},
	);

	router.delete(
		'/organization/accounts/:role/:email',
		verifyToken,
		requireRole('org_admin', 'org_manager'),
		async (req, res) => {
			if (!req.user.organizationId) {
				return res.status(403).json({ error: 'Organization scope is required' });
			}
			const role = req.params.role;
			if (!organizationAccountRoles.includes(role)) {
				return res.status(400).json({ error: 'Invalid organization account role' });
			}
			if (
				req.user.role === 'org_manager' &&
				!organizationManagerAccountRoles.includes(role)
			) {
				return res.status(403).json({ error: 'This account type cannot be managed here' });
			}
			try {
				const removed = await userRepository.removeOrganizationAccount(
					req.params.email,
					req.user.organizationId,
					role,
				);
				if (!removed) {
					return res.status(404).json({ error: 'Organization account not found' });
				}
				return res.status(200).json({ message: 'Organization account deleted' });
			} catch (error) {
				console.error('Failed to delete organization account', error);
				return res.status(500).json({ error: 'Internal server error' });
			}
		},
	);
};
