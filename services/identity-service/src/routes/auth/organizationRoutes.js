module.exports = function registerRoutes(router, context) {
	const {
		bcrypt,
		userRepository,
		organizationRepository,
		organizationCreateSchema,
		organizationUpdateSchema,
		verifyToken,
		requireRole,
		organizationAccountSchema,
		orgAdminUpdateSchema,
		organizationNameUpdateSchema,
		createUser,
		isDuplicateEmailError,
		emailMatchesOrganization,
		findAccountOrganization,
	} = context;

	router.post('/organizations', verifyToken, requireRole('admin'), async (req, res) => {
		const parsed = organizationCreateSchema.safeParse(req.body);
		if (!parsed.success) {
			return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid organization' });
		}
		try {
			const organization = await organizationRepository.create(parsed.data);
			if (!organization) {
				return res.status(409).json({
					error: 'Organization ID or email domain is already assigned',
				});
			}
			return res.status(201).json(organization);
		} catch (error) {
			if (error.code === 'ORGANIZATION_DOMAIN_TAKEN') {
				return res.status(409).json({ error: error.message });
			}
			return res.status(500).json({ error: 'Internal server error' });
		}
	});

	router.get('/organizations', verifyToken, requireRole('admin'), async (_req, res) => {
		try {
			return res.status(200).json(await organizationRepository.list());
		} catch {
			return res.status(500).json({ error: 'Internal server error' });
		}
	});

	router.patch('/organizations/:organizationId', verifyToken, requireRole('admin'), async (req, res) => {
		const parsed = organizationUpdateSchema.safeParse(req.body);
		if (!parsed.success) {
			return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid organization update' });
		}
		try {
			const organization = await organizationRepository.update(
				req.params.organizationId,
				parsed.data,
			);
			if (!organization) {
				return res.status(404).json({ error: 'Organization not found' });
			}
			return res.status(200).json(organization);
		} catch (error) {
			if (
				error.code === 'ORGANIZATION_DOMAIN_LOCKED' ||
				error.code === 'ORGANIZATION_DOMAIN_TAKEN'
			) {
				return res.status(409).json({ error: error.message });
			}
			return res.status(500).json({ error: 'Internal server error' });
		}
	});

	router.delete('/organizations/:organizationId', verifyToken, requireRole('admin'), async (req, res) => {
		const organizationId = req.params.organizationId.trim().toLowerCase();
		try {
			const organization = await organizationRepository.findById(organizationId);
			if (!organization) {
				return res.status(404).json({ error: 'Organization not found' });
			}
			for (const role of ['org_admin', 'org_manager', 'teacher', 'student']) {
				const accounts = await userRepository.listByRole(role);
				if (accounts.some((account) => account.organizationId === organizationId)) {
					return res.status(409).json({
						error: 'Organization has linked accounts',
					});
				}
			}
			const removed = await organizationRepository.remove(organizationId);
			if (!removed) {
				return res.status(404).json({ error: 'Organization not found' });
			}
			return res.status(200).json({ message: 'Organization deleted' });
		} catch {
			return res.status(500).json({ error: 'Internal server error' });
		}
	});

	router.get('/organization', verifyToken, requireRole('org_admin'), async (req, res) => {
		if (!req.user.organizationId) {
			return res.status(403).json({ error: 'Organization scope is required' });
		}
		try {
			const organization = await organizationRepository.findById(req.user.organizationId);
			if (!organization) {
				return res.status(404).json({ error: 'Organization not found' });
			}
			return res.status(200).json(organization);
		} catch (error) {
			console.error('Failed to load organization settings', error);
			return res.status(500).json({ error: 'Internal server error' });
		}
	});

	router.patch('/organization', verifyToken, requireRole('org_admin'), async (req, res) => {
		if (!req.user.organizationId) {
			return res.status(403).json({ error: 'Organization scope is required' });
		}
		const parsed = organizationNameUpdateSchema.safeParse(req.body);
		if (!parsed.success) {
			return res.status(400).json({
				error: parsed.error.issues[0]?.message || 'Invalid organization update',
			});
		}
		try {
			const organization = await organizationRepository.update(
				req.user.organizationId,
				parsed.data,
			);
			if (!organization) {
				return res.status(404).json({ error: 'Organization not found' });
			}
			return res.status(200).json(organization);
		} catch (error) {
			console.error('Failed to update organization settings', error);
			return res.status(500).json({ error: 'Internal server error' });
		}
	});

	router.post('/org-admins', verifyToken, requireRole('admin'), async (req, res) => {
		const parsed = organizationAccountSchema.safeParse(req.body);
		if (!parsed.success) {
			return res.status(400).json({ error: 'Valid organization admin details are required' });
		}
		if (!parsed.data.organizationId) {
			return res.status(400).json({ error: 'organizationId is required' });
		}
		try {
			const organization = await findAccountOrganization(res, parsed.data.organizationId);
			if (!organization) return;
			if (!emailMatchesOrganization(parsed.data.email, organization)) {
				return res.status(400).json({ error: 'Email must use the organization domain' });
			}
			await createUser({
				email: parsed.data.email,
				password: parsed.data.password,
				name: parsed.data.name,
				role: 'org_admin',
				organizationId: parsed.data.organizationId,
			});
			return res.status(201).json({ message: 'Organization admin created' });
		} catch (error) {
			if (isDuplicateEmailError(error)) {
				return res.status(409).json({ error: 'Email already exists' });
			}
			return res.status(500).json({ error: 'Internal server error' });
		}
	});

	router.get('/organizations/:organizationId/org-admins', verifyToken, requireRole('admin'), async (req, res) => {
		try {
			const organization = await organizationRepository.findById(req.params.organizationId);
			if (!organization) {
				return res.status(404).json({ error: 'Organization not found' });
			}
			const admins = await userRepository.listByRole('org_admin');
			return res.status(200).json({
				orgAdmins: admins
					.filter((admin) => admin.organizationId === req.params.organizationId.toLowerCase())
					.map(({ email, name, organizationId }) => ({ email, name, organizationId })),
			});
		} catch {
			return res.status(500).json({ error: 'Internal server error' });
		}
	});

	router.patch('/org-admins/:email', verifyToken, requireRole('admin'), async (req, res) => {
		const parsed = orgAdminUpdateSchema.safeParse(req.body);
		if (!parsed.success) {
			return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid organization admin update' });
		}
		try {
			const email = req.params.email.trim().toLowerCase();
			const existing = await userRepository.findByEmail(email);
			if (!existing || existing.role !== 'org_admin') {
				return res.status(404).json({ error: 'Organization admin not found' });
			}
			if (parsed.data.organizationId) {
				const organization = await findAccountOrganization(
					res,
					parsed.data.organizationId,
				);
				if (!organization) return;
				if (
					parsed.data.organizationId !== existing.organizationId &&
					!emailMatchesOrganization(email, organization)
				) {
					return res.status(400).json({ error: 'Email must use the organization domain' });
				}
			}
			const updates = {};
			if (parsed.data.name) updates.name = parsed.data.name;
			if (parsed.data.organizationId) updates.organizationId = parsed.data.organizationId;
			const updated = await userRepository.updateAccount(email, updates);
			if (!updated) {
				return res.status(404).json({ error: 'Organization admin not found' });
			}
			if (parsed.data.password) {
				const passwordHash = await bcrypt.hash(parsed.data.password, 10);
				await userRepository.updatePassword(email, passwordHash, true);
			}
			return res.status(200).json({
				email: updated.email,
				name: updated.name,
				role: updated.role,
				organizationId: updated.organizationId,
			});
		} catch {
			return res.status(500).json({ error: 'Internal server error' });
		}
	});

	router.delete('/org-admins/:email', verifyToken, requireRole('admin'), async (req, res) => {
		try {
			const email = req.params.email.trim().toLowerCase();
			const existing = await userRepository.findByEmail(email);
			if (!existing || existing.role !== 'org_admin') {
				return res.status(404).json({ error: 'Organization admin not found' });
			}
			const removed = await userRepository.remove(email);
			if (!removed) {
				return res.status(404).json({ error: 'Organization admin not found' });
			}
			return res.status(200).json({ message: 'Organization admin deleted' });
		} catch {
			return res.status(500).json({ error: 'Internal server error' });
		}
	});

	router.post('/org-managers', verifyToken, requireRole('admin', 'org_admin'), async (req, res) => {
		const parsed = organizationAccountSchema.safeParse(req.body);
		if (!parsed.success) {
			return res.status(400).json({ error: 'Valid organization manager details are required' });
		}
		const organizationId =
			req.user.role === 'admin'
				? parsed.data.organizationId
				: req.user.organizationId;
		if (!organizationId) {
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
				role: 'org_manager',
				organizationId,
			});
			return res.status(201).json({ message: 'Organization manager created' });
		} catch (error) {
			if (isDuplicateEmailError(error)) {
				return res.status(409).json({ error: 'Email already exists' });
			}
			return res.status(500).json({ error: 'Internal server error' });
		}
	});
};
