module.exports = function registerRoutes(router, context) {
	const {
		userRepository,
		organizationGroupRepository,
		verifyToken,
		requireRole,
		studentVerificationSchema,
		teacherResolutionSchema,
		organizationGroupCreateSchema,
		organizationGroupMembersSchema,
		organizationGroupIdsSchema,
		organizationGroupRoles,
		organizationGroupScope,
		groupSummary,
	} = context;

	router.get('/students', verifyToken, requireRole('admin', 'org_admin', 'org_manager', 'teacher'), async (req, res) => {
		try {
			if (req.user.role !== 'admin' && !req.user.organizationId) {
				return res.status(403).json({ error: 'Organization scope is required' });
			}
			return res.status(200).json({
				students:
					req.user.role === 'admin'
						? await userRepository.listStudents()
						: await userRepository.listStudents(req.user.organizationId || null),
			});
		} catch (error) {
			console.error('Failed to list students', error);
			return res.status(500).json({ error: 'Internal server error' });
		}
	});

	router.get('/groups', verifyToken, requireRole(...organizationGroupRoles), async (req, res) => {
		const organizationId = organizationGroupScope(req, res);
		if (!organizationId) return;
		try {
			const groups = await organizationGroupRepository.listByOrganization(organizationId);
			return res.status(200).json({ groups: groups.map(groupSummary) });
		} catch (error) {
			console.error('Failed to list organization groups', error);
			return res.status(500).json({ error: 'Internal server error' });
		}
	});

	router.post('/groups', verifyToken, requireRole(...organizationGroupRoles), async (req, res) => {
		const organizationId = organizationGroupScope(req, res);
		if (!organizationId) return;
		const parsed = organizationGroupCreateSchema.safeParse(req.body);
		if (!parsed.success) {
			return res.status(400).json({ error: 'Valid group details are required' });
		}
		try {
			const group = await organizationGroupRepository.create({
				organizationId,
				name: parsed.data.name,
				createdBy: req.user.email,
			});
			return res.status(201).json({ group: groupSummary(group) });
		} catch (error) {
			console.error('Failed to create organization group', error);
			return res.status(500).json({ error: 'Internal server error' });
		}
	});

	router.post('/groups/internal/members', async (req, res) => {
		const internalApiKey = process.env.INTERNAL_API_KEY;
		if (!internalApiKey || req.get('x-internal-key') !== internalApiKey) {
			return res.status(401).json({ error: 'Unauthorized' });
		}
		const parsed = organizationGroupIdsSchema.safeParse(req.body);
		if (!parsed.success) {
			return res.status(400).json({ error: 'Invalid organization group request' });
		}
		try {
			const groups = await Promise.all(
				parsed.data.groupIds.map((groupId) =>
					organizationGroupRepository.findById(parsed.data.organizationId, groupId),
				),
			);
			if (groups.some((group) => !group)) {
				return res.status(404).json({ error: 'One or more groups were not found' });
			}
			const memberEmails = [...new Set(groups.flatMap((group) => group.members))];
			const registeredMembers = [];
			for (let index = 0; index < memberEmails.length; index += 100) {
				registeredMembers.push(
					...(await userRepository.findStudentsByEmails(
						memberEmails.slice(index, index + 100),
						parsed.data.organizationId,
					)),
				);
			}
			return res.status(200).json({
				studentEmails: registeredMembers.map(({ email }) => email),
			});
		} catch (error) {
			console.error('Failed to resolve organization group members', error);
			return res.status(500).json({ error: 'Internal server error' });
		}
	});

	router.get(
		'/groups/:groupId',
		verifyToken,
		requireRole(...organizationGroupRoles),
		async (req, res) => {
			const organizationId = organizationGroupScope(req, res);
			if (!organizationId) return;
			try {
				const group = await organizationGroupRepository.findById(
					organizationId,
					req.params.groupId,
				);
				if (!group) return res.status(404).json({ error: 'Group not found' });
				const students = await userRepository.listStudents(organizationId);
				const studentsByEmail = new Map(students.map((student) => [student.email, student]));
				return res.status(200).json({
					group: {
						...groupSummary(group),
						members: group.members
							.map((email) => studentsByEmail.get(email))
							.filter(Boolean),
					},
				});
			} catch (error) {
				console.error('Failed to retrieve organization group', error);
				return res.status(500).json({ error: 'Internal server error' });
			}
		},
	);

	router.patch(
		'/groups/:groupId',
		verifyToken,
		requireRole('org_admin', 'org_manager'),
		async (req, res) => {
			const organizationId = organizationGroupScope(req, res);
			if (!organizationId) return;
			const parsed = organizationGroupCreateSchema.safeParse(req.body);
			if (!parsed.success) {
				return res.status(400).json({ error: 'Valid group name is required' });
			}
			try {
				const group = await organizationGroupRepository.rename(
					organizationId,
					req.params.groupId,
					parsed.data.name,
				);
				if (!group) return res.status(404).json({ error: 'Group not found' });
				return res.status(200).json({ group: groupSummary(group) });
			} catch (error) {
				console.error('Failed to rename organization group', error);
				return res.status(500).json({ error: 'Internal server error' });
			}
		},
	);

	router.patch(
		'/groups/:groupId/members',
		verifyToken,
		requireRole(...organizationGroupRoles),
		async (req, res) => {
			const organizationId = organizationGroupScope(req, res);
			if (!organizationId) return;
			const parsed = organizationGroupMembersSchema.safeParse(req.body);
			if (!parsed.success) {
				return res.status(400).json({ error: 'Valid group member changes are required' });
			}
			try {
				let group = await organizationGroupRepository.findById(
					organizationId,
					req.params.groupId,
				);
				if (!group) return res.status(404).json({ error: 'Group not found' });

				if (parsed.data.addEmails.length) {
					const registered = await userRepository.findStudentsByEmails(
						parsed.data.addEmails,
						organizationId,
					);
					if (registered.length !== parsed.data.addEmails.length) {
						return res.status(422).json({
							error: 'One or more selected students are not registered in this organization',
						});
					}
					group = await organizationGroupRepository.addMembers(
						organizationId,
						req.params.groupId,
						parsed.data.addEmails,
					);
				}
				if (parsed.data.removeEmails.length) {
					const membersToRemove = parsed.data.removeEmails.filter((email) =>
						group.members.includes(email),
					);
					if (membersToRemove.length) {
						group = await organizationGroupRepository.removeMembers(
							organizationId,
							req.params.groupId,
							membersToRemove,
						);
					}
				}
				if (!group) return res.status(404).json({ error: 'Group not found' });
				return res.status(200).json({ group: groupSummary(group) });
			} catch (error) {
				console.error('Failed to update organization group members', error);
				return res.status(500).json({ error: 'Internal server error' });
			}
		},
	);

	router.delete(
		'/groups/:groupId',
		verifyToken,
		requireRole('org_admin'),
		async (req, res) => {
			const organizationId = organizationGroupScope(req, res);
			if (!organizationId) return;
			try {
				const group = await organizationGroupRepository.remove(
					organizationId,
					req.params.groupId,
				);
				if (!group) return res.status(404).json({ error: 'Group not found' });
				return res.status(200).json({ message: 'Group deleted' });
			} catch (error) {
				console.error('Failed to delete organization group', error);
				return res.status(500).json({ error: 'Internal server error' });
			}
		},
	);

	router.post(
		'/students/verify',
		verifyToken,
		requireRole('admin', 'org_admin', 'org_manager', 'teacher'),
		async (req, res) => {
			const parsed = studentVerificationSchema.safeParse(req.body);
			if (!parsed.success) {
				return res.status(400).json({ error: parsed.error.message });
			}

			try {
				if (req.user.role !== 'admin' && !req.user.organizationId) {
					return res.status(403).json({ error: 'Organization scope is required' });
				}
				const students = await userRepository.findStudentsByEmails(
					parsed.data.studentEmails,
					req.user.role === 'admin'
						? parsed.data.organizationId
						: req.user.organizationId,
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
					.filter(
						(user) =>
							user &&
							['admin', 'teacher'].includes(user.role) &&
							user.organizationId === parsed.data.organizationId,
					)
					.map(({ email, name }) => ({ email, name })),
			});
		} catch (error) {
			console.error('Failed to resolve teacher names', error);
			return res.status(500).json({ error: 'Internal server error' });
		}
	});
};
