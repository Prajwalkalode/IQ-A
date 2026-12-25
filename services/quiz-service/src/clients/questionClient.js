const { resolveServiceUrl } = require('./serviceUrl');

class QuestionServiceError extends Error {
	constructor(message, cause) {
		super(message, { cause });
		this.name = 'QuestionServiceError';
		this.upstream = true;
	}
}

async function questionServiceUrl(path) {
	const baseUrl = await resolveServiceUrl(
		'QUESTION_SERVICE_URL',
		'QUESTION_SERVICE_URL_PARAMETER',
		QuestionServiceError,
	);
	return `${baseUrl}${path}`;
}

async function requestQuestionService(path, options = {}) {
	if (!process.env.INTERNAL_API_KEY) {
		throw new QuestionServiceError('INTERNAL_API_KEY is not configured');
	}

	let response;
	try {
		response = await fetch(await questionServiceUrl(path), {
			...options,
			headers: {
				'x-internal-key': process.env.INTERNAL_API_KEY,
				...(options.body ? { 'content-type': 'application/json' } : {}),
				...options.headers,
			},
			signal: AbortSignal.timeout(5000),
		});
	} catch (error) {
		throw new QuestionServiceError('Question service request failed', error);
	}

	if (!response.ok) {
		throw new QuestionServiceError(`Question service returned ${response.status}`);
	}

	try {
		return await response.json();
	} catch (error) {
		throw new QuestionServiceError('Question service returned an invalid response', error);
	}
}

function topicQuery(topic) {
	return typeof topic === 'string' && topic.trim()
		? `&topic=${encodeURIComponent(topic.trim().toLowerCase())}`
		: '';
}

function organizationScopeQuery(organizationId) {
	return organizationId
		? `organizationId=${encodeURIComponent(organizationId)}`
		: 'scope=global';
}

async function countQuestions(topic, organizationId) {
	const queries = [organizationScopeQuery(organizationId)];
	if (typeof topic === 'string' && topic.trim()) {
		queries.push(`topic=${encodeURIComponent(topic.trim().toLowerCase())}`);
	}
	const response = await requestQuestionService(
		`/questions/internal/count?${queries.join('&')}`,
	);
	if (
		!response ||
		!Number.isSafeInteger(response.available) ||
		response.available < 0
	) {
		throw new QuestionServiceError('Question service returned an invalid count');
	}

	return response.available;
}

async function getRandomQuestions(count, topic, organizationId) {
	const response = await requestQuestionService(
		`/questions/internal/random?count=${encodeURIComponent(count)}${topicQuery(topic)}&${organizationScopeQuery(organizationId)}`,
	);
	if (!response || !Array.isArray(response.questions)) {
		throw new QuestionServiceError('Question service returned invalid questions');
	}
	if (
		Object.prototype.hasOwnProperty.call(response, 'available') &&
		(!Number.isSafeInteger(response.available) || response.available < 0)
	) {
		throw new QuestionServiceError('Question service returned an invalid count');
	}
	if (
		response.questions.some(
			(question) =>
				!question ||
				typeof question._id !== 'string' ||
				typeof question.text !== 'string' ||
				!Array.isArray(question.options) ||
				question.options.some((option) => typeof option !== 'string'),
		)
	) {
		throw new QuestionServiceError('Question service returned invalid questions');
	}

	return response;
}

async function getQuestionsByIds(ids, organizationId) {
	const response = await requestQuestionService('/questions/internal/selected', {
		method: 'POST',
		body: JSON.stringify({
			ids,
			...(organizationId ? { organizationId } : { scope: 'global' }),
		}),
	});
	if (!response || !Array.isArray(response.questions)) {
		throw new QuestionServiceError('Question service returned invalid selected questions');
	}
	if (
		response.questions.some(
			(question) =>
				!question ||
				typeof question._id !== 'string' ||
				typeof question.text !== 'string' ||
				!Array.isArray(question.options) ||
				question.options.some((option) => typeof option !== 'string') ||
				(question.topic !== undefined && typeof question.topic !== 'string'),
		)
	) {
		throw new QuestionServiceError('Question service returned invalid selected questions');
	}

	return response.questions;
}

module.exports = { countQuestions, getQuestionsByIds, getRandomQuestions };
