const express = require('express');
const { ZodError } = require('zod');
const questionRepository = require('../repositories/questionRepository');
const {
	questionImportInputSchema,
	questionImportSchema,
	questionSchema,
	questionTagsSchema,
} = require('../schemas/questionSchema');
const internalOnly = require('../middleware/internalOnly');
const requireRole = require('../middleware/requireRole');
const verifyToken = require('../middleware/verifyToken');

const router = express.Router();
function requireOrganizationScopeForAdmins(req, res, next) {
	if (req.user.role === 'org_admin' && !req.user.organizationId) {
		return res.status(403).json({ error: 'Organization scope is required' });
	}
	return next();
}

const questionManager = [
	verifyToken,
	requireRole('org_admin', 'teacher'),
	requireOrganizationScopeForAdmins,
];
const questionIdPattern = /^[a-f\d]{24}$/i;

function isQuestionId(value) {
	return typeof value === 'string' && questionIdPattern.test(value);
}

function parsePositiveInteger(value) {
	if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
		return null;
	}

	const parsed = Number(value);
	return Number.isSafeInteger(parsed) ? parsed : null;
}

function internalOrganizationId(scope) {
	if (scope === 'global') return null;
	return typeof scope === 'string' && scope.trim()
		? scope.trim().toLowerCase()
		: undefined;
}

function userOrganizationScope(user) {
	if (user.role === 'admin') return undefined;
	return user.organizationId || null;
}

function normalizedEmail(email) {
	return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function requestTags(value) {
	if (value === undefined) return [];
	return Array.isArray(value) ? value : [value];
}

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

router.get('/subjects', ...questionManager, async (req, res) => {
	try {
		const subjects = await questionRepository.listTopics(
			userOrganizationScope(req.user),
		);
		return res.status(200).json({ subjects });
	} catch (error) {
		console.error('Failed to list question subjects', error);
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.get('/tags', ...questionManager, async (req, res) => {
	try {
		const topic =
			typeof req.query.topic === 'string' && req.query.topic.trim()
				? req.query.topic.trim().toLowerCase()
				: undefined;
		const tags = await questionRepository.listTags(
			userOrganizationScope(req.user),
			topic,
		);
		return res.status(200).json({ tags });
	} catch (error) {
		console.error('Failed to list question tags', error);
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.post('/bulk', ...questionManager, async (req, res) => {
	try {
		const topic =
			typeof req.body?.topic === 'string'
				? req.body.topic.trim().toLowerCase()
				: '';
		const questions = req.body?.questions;
		if (
			!topic ||
			topic.length > 100 ||
			!Array.isArray(questions) ||
			questions.length < 1 ||
			questions.length > 100
		) {
			return res.status(400).json({
				error: 'topic and 1 to 100 questions are required',
			});
		}

		const parsedQuestions = questions.map((question) => questionImportInputSchema.parse(question));
		const importedQuestions = parsedQuestions.map((question) =>
			questionImportSchema.parse({
				...question,
				topic,
				createdBy: req.user.email,
				createdByName: req.user.name,
				organizationId: req.user.organizationId,
			}),
		);
		const created = await questionRepository.createMany(importedQuestions);
		return res.status(201).json({ questions: created });
	} catch (error) {
		if (error instanceof ZodError) {
			return res.status(400).json({ error: error.message });
		}
		if (error.name === 'TransactionCanceledException') {
			return res.status(409).json({ error: 'Question import could not be completed; try again' });
		}
		console.error('Failed to import questions', error);
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.post('/', ...questionManager, async (req, res) => {
	try {
		const body = req.body || {};
		const questionInput = questionSchema.parse({
			text: body.text,
			options: body.options,
			correctIndex: body.correctIndex,
			topic: body.topic,
			tags: body.tags,
			createdBy: req.user.email,
			createdByName: req.user.name,
			organizationId: req.user.organizationId,
		});
		const question = await questionRepository.create(questionInput);
		return res.status(201).json(question);
	} catch (error) {
		if (error instanceof ZodError) {
			return res.status(400).json({ error: error.message });
		}

		console.error('Failed to create question', error);
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.get('/', ...questionManager, async (req, res) => {
	try {
		const page = req.query.page === undefined ? 1 : parsePositiveInteger(req.query.page);
		const requestedLimit =
			req.query.limit === undefined ? 20 : parsePositiveInteger(req.query.limit);
		if (!page || !requestedLimit) {
			return res.status(400).json({ error: 'page and limit must be positive integers' });
		}

		const limit = Math.min(requestedLimit, 100);
		if (!Number.isSafeInteger((page - 1) * limit)) {
			return res.status(400).json({ error: 'page and limit must be positive integers' });
		}

		const topic =
			typeof req.query.topic === 'string' && req.query.topic.trim()
				? req.query.topic.trim().toLowerCase()
				: undefined;
		const search =
			typeof req.query.search === 'string' ? req.query.search.trim() : '';
		const tagsResult = questionTagsSchema.safeParse(requestTags(req.query.tags));
		if (!tagsResult.success || search.length > 200) {
			return res.status(400).json({
				error: 'search or tags contain invalid values',
			});
		}
		const tagMatch = req.query.tagMatch === undefined ? 'any' : req.query.tagMatch;
		if (tagMatch !== 'any' && tagMatch !== 'all') {
			return res.status(400).json({ error: 'tagMatch must be any or all' });
		}
		const { questions, total } = await questionRepository.list({
			topic,
			search,
			tags: tagsResult.data,
			tagMatch,
			page,
			limit,
			organizationId: userOrganizationScope(req.user),
		});

		return res.status(200).json({ questions, total, page, limit });
	} catch (error) {
		console.error('Failed to list questions', error);
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.put('/:id/tags', ...questionManager, async (req, res) => {
	try {
		if (!isQuestionId(req.params.id)) {
			return res.status(400).json({ error: 'Invalid question ID' });
		}

		const parsedTags = questionTagsSchema.safeParse(req.body?.tags);
		if (!parsedTags.success) {
			return res.status(400).json({ error: parsedTags.error.message });
		}
		const organizationId = userOrganizationScope(req.user);
		const existingQuestion = await questionRepository.findById(
			req.params.id,
			organizationId,
		);
		if (!existingQuestion) {
			return res.status(404).json({ error: 'Question not found' });
		}

		const currentTags = existingQuestion.tags || [];
		const nextTags = parsedTags.data;
		const removedTags = currentTags.filter((tag) => !nextTags.includes(tag));
		const isQuestionOwner =
			normalizedEmail(existingQuestion.createdBy) === normalizedEmail(req.user.email);
		const canRemoveTags = isQuestionOwner || req.user.role === 'org_admin';
		if (removedTags.length && !canRemoveTags) {
			return res.status(403).json({
				error: 'Only the question creator or an organization admin can remove tags',
			});
		}

		if (
			currentTags.length === nextTags.length &&
			currentTags.every((tag, index) => tag === nextTags[index])
		) {
			return res.status(200).json(existingQuestion);
		}

		const updatedQuestion = await questionRepository.updateTags(
			req.params.id,
			nextTags,
			organizationId,
			existingQuestion.__v,
		);
		if (!updatedQuestion) {
			return res.status(409).json({ error: 'Question changed; reload and try again' });
		}
		return res.status(200).json(updatedQuestion);
	} catch (error) {
		if (error instanceof ZodError) {
			return res.status(400).json({ error: error.message });
		}
		console.error('Failed to update question tags', error);
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.get('/:id', ...questionManager, async (req, res) => {
	try {
		if (!isQuestionId(req.params.id)) {
			return res.status(400).json({ error: 'Invalid question ID' });
		}

		const question = await questionRepository.findById(
			req.params.id,
			userOrganizationScope(req.user),
		);
		if (!question) {
			return res.status(404).json({ error: 'Question not found' });
		}

		return res.status(200).json(question);
	} catch (error) {
		console.error('Failed to retrieve question', error);
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.put('/:id', ...questionManager, async (req, res) => {
	try {
		if (!isQuestionId(req.params.id)) {
			return res.status(400).json({ error: 'Invalid question ID' });
		}

		const updates = {};
		for (const field of ['text', 'options', 'correctIndex', 'topic']) {
			if (Object.prototype.hasOwnProperty.call(req.body || {}, field)) {
				updates[field] = req.body[field];
			}
		}

		const existingQuestion = await questionRepository.findById(
			req.params.id,
			userOrganizationScope(req.user),
		);
		if (!existingQuestion) {
			return res.status(404).json({ error: 'Question not found' });
		}

		const validatedQuestion = questionSchema.parse({
			text: Object.hasOwn(updates, 'text') ? updates.text : existingQuestion.text,
			options: Object.hasOwn(updates, 'options')
				? updates.options
				: existingQuestion.options,
			correctIndex: Object.hasOwn(updates, 'correctIndex')
				? updates.correctIndex
				: existingQuestion.correctIndex,
			topic: Object.hasOwn(updates, 'topic') ? updates.topic : existingQuestion.topic,
			tags: existingQuestion.tags || [],
			createdBy: existingQuestion.createdBy,
			createdByName: existingQuestion.createdByName,
		});

		const question = await questionRepository.update(
			req.params.id,
			validatedQuestion,
			userOrganizationScope(req.user),
		);
		if (!question) {
			return res.status(404).json({ error: 'Question not found' });
		}

		return res.status(200).json(question);
	} catch (error) {
		if (error instanceof ZodError) {
			return res.status(400).json({ error: error.message });
		}

		console.error('Failed to update question', error);
		return res.status(500).json({ error: 'Internal server error' });
	}
});

router.delete('/:id', ...questionManager, async (req, res) => {
	try {
		if (!isQuestionId(req.params.id)) {
			return res.status(400).json({ error: 'Invalid question ID' });
		}

		const question = await questionRepository.deleteById(
			req.params.id,
			userOrganizationScope(req.user),
		);
		if (!question) {
			return res.status(404).json({ error: 'Question not found' });
		}

		return res.status(200).json({ message: 'Question deleted' });
	} catch (error) {
		console.error('Failed to delete question', error);
		return res.status(500).json({ error: 'Internal server error' });
	}
});

module.exports = router;