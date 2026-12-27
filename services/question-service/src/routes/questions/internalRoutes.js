module.exports = function registerRoutes(router, context) {
	const {
		questionRepository,
		internalOnly,
		isQuestionId,
		parsePositiveInteger,
		internalOrganizationId,
	} = context;

	router.get('/internal/random', internalOnly, async (req, res) => {
		try {
			const count = parsePositiveInteger(req.query.count);
			if (!count) {
				return res.status(400).json({ error: 'count must be a positive integer' });
			}

			const topic =
				typeof req.query.topic === 'string' && req.query.topic.trim()
					? req.query.topic.trim().toLowerCase()
					: undefined;
			const { available, questions } = await questionRepository.findRandomByTopic(
				topic,
				count,
				internalOrganizationId(req.query.organizationId || req.query.scope),
			);

			const response = { questions };
			if (available < count) {
				response.available = available;
			}

			return res.status(200).json(response);
		} catch (error) {
			console.error('Failed to select random questions', error);
			return res.status(500).json({ error: 'Internal server error' });
		}
	});

	router.get('/internal/count', internalOnly, async (req, res) => {
		try {
			const topic =
				typeof req.query.topic === 'string' && req.query.topic.trim()
					? req.query.topic.trim().toLowerCase()
					: undefined;
			const available = await questionRepository.countByTopic(
				topic,
				internalOrganizationId(req.query.organizationId || req.query.scope),
			);
			return res.status(200).json({ available });
		} catch (error) {
			console.error('Failed to count questions', error);
			return res.status(500).json({ error: 'Internal server error' });
		}
	});

	router.post('/internal/selected', internalOnly, async (req, res) => {
		try {
			const { ids } = req.body || {};
			if (
				!Array.isArray(ids) ||
				ids.length === 0 ||
				ids.length > 100 ||
				ids.some((id) => !isQuestionId(id)) ||
				new Set(ids.map((id) => id.toLowerCase())).size !== ids.length
			) {
				return res.status(400).json({
					error: 'ids must contain 1 to 100 unique valid question IDs',
				});
			}

			const questions = await questionRepository.findByIds(
				ids,
				internalOrganizationId(req.body.organizationId || req.body.scope),
			);
			return res.status(200).json({
				questions: questions
					.filter(Boolean)
					.map(({ _id, text, options, topic }) => ({ _id, text, options, topic })),
			});
		} catch (error) {
			console.error('Failed to retrieve selected questions', error);
			return res.status(500).json({ error: 'Internal server error' });
		}
	});

	router.post('/internal/answers', internalOnly, async (req, res) => {
		try {
			const { ids } = req.body || {};
			if (!Array.isArray(ids) || ids.some((id) => !isQuestionId(id))) {
				return res.status(400).json({ error: 'ids must be an array of valid question IDs' });
			}

			const questions = await questionRepository.findAnswersByIds(
				ids,
				internalOrganizationId(req.body.organizationId || req.body.scope),
			);
			return res.status(200).json(questions);
		} catch (error) {
			console.error('Failed to retrieve question answers', error);
			return res.status(500).json({ error: 'Internal server error' });
		}
	});
};
