const { randomInt, randomUUID } = require('node:crypto');
const {
	DeleteCommand,
	GetCommand,
	PutCommand,
	ScanCommand,
	TransactWriteCommand,
	UpdateCommand,
} = require('@aws-sdk/lib-dynamodb');
const documentClient = require('./dynamoClient');
const {
	questionImportBatchSchema,
	questionSchema,
	questionTagsSchema,
} = require('../schemas/questionSchema');

function tableName() {
	const name = process.env.QUESTIONS_TABLE;
	if (!name) {
		throw new Error('QUESTIONS_TABLE is not configured');
	}
	return name;
}

function toQuestion(item) {
	if (!item) {
		return null;
	}
	const { questionId, ...question } = item;
	return {
		...question,
		...(Array.isArray(item.tags) ? { tags: item.tags } : {}),
		_id: item._id || questionId,
	};
}

async function scanQuestions(topic, organizationId) {
	const questions = [];
	let ExclusiveStartKey;
	do {
		const input = {
			TableName: tableName(),
			ConsistentRead: true,
			ExclusiveStartKey,
		};
		const filters = [];
		const names = {};
		const values = {};
		if (topic) {
			filters.push('#topic = :topic');
			names['#topic'] = 'topic';
			values[':topic'] = topic;
		}
		if (organizationId === null) {
			filters.push('attribute_not_exists(#organizationId)');
			names['#organizationId'] = 'organizationId';
		} else if (organizationId) {
			filters.push('#organizationId = :organizationId');
			names['#organizationId'] = 'organizationId';
			values[':organizationId'] = organizationId;
		}
		if (filters.length) {
			input.FilterExpression = filters.join(' AND ');
			input.ExpressionAttributeNames = names;
			if (Object.keys(values).length) {
				input.ExpressionAttributeValues = values;
			}
		}
		const result = await documentClient.send(new ScanCommand(input));
		questions.push(...(result.Items || []).map(toQuestion));
		ExclusiveStartKey = result.LastEvaluatedKey;
	} while (ExclusiveStartKey);
	return questions;
}

async function create(input) {
	const data = questionSchema.parse(input);
	const now = new Date().toISOString();
	const id = randomUUID().replaceAll('-', '').slice(0, 24);
	const question = {
		_id: id,
		questionId: id,
		__v: 0,
		...data,
		createdAt: now,
		updatedAt: now,
	};
	await documentClient.send(
		new PutCommand({
			TableName: tableName(),
			Item: question,
			ConditionExpression: 'attribute_not_exists(#questionId)',
			ExpressionAttributeNames: { '#questionId': 'questionId' },
		}),
	);
	return toQuestion(question);
}

async function createMany(inputs) {
	const data = questionImportBatchSchema.parse(inputs);

	const now = new Date().toISOString();
	const questions = data.map((questionData) => {
		const id = randomUUID().replaceAll('-', '').slice(0, 24);
		return {
			_id: id,
			questionId: id,
			__v: 0,
			...questionData,
			createdAt: now,
			updatedAt: now,
		};
	});

	await documentClient.send(
		new TransactWriteCommand({
			TransactItems: questions.map((question) => ({
				Put: {
					TableName: tableName(),
					Item: question,
					ConditionExpression: 'attribute_not_exists(#questionId)',
					ExpressionAttributeNames: { '#questionId': 'questionId' },
				},
			})),
		}),
	);
	return questions.map(toQuestion);
}

async function countByTopic(topic, organizationId) {
	return (await scanQuestions(topic, organizationId)).length;
}

async function findRandomByTopic(topic, count, organizationId) {
	const questions = await scanQuestions(topic, organizationId);
	const sampleSize = Math.min(count, questions.length);
	for (let index = 0; index < sampleSize; index += 1) {
		const swapIndex = index + randomInt(questions.length - index);
		[questions[index], questions[swapIndex]] = [questions[swapIndex], questions[index]];
	}
	return {
		available: questions.length,
		questions: questions.slice(0, sampleSize).map(({ _id, text, options }) => ({
			_id,
			text,
			options,
		})),
	};
}

async function findAnswersByIds(ids, organizationId) {
	if (ids.length === 0) {
		return [];
	}
	const questions = await scanQuestions(undefined, organizationId);
	const idSet = new Set(ids.map((id) => id.toLowerCase()));
	return questions
		.filter((question) => idSet.has(question._id.toLowerCase()))
		.map(({ _id, correctIndex }) => ({ _id, correctIndex }));
}

async function list({
	topic,
	search,
	tags = [],
	tagMatch = 'any',
	page,
	limit,
	organizationId,
}) {
	const questions = await scanQuestions(topic, organizationId);
	const normalizedSearch = search?.trim().toLowerCase();
	const selectedTags = tags.map((tag) => tag.trim().toLowerCase());
	const filteredQuestions = questions.filter((question) => {
		if (normalizedSearch && !question.text.toLowerCase().includes(normalizedSearch)) {
			return false;
		}
		if (selectedTags.length) {
			const questionTags = new Set(question.tags || []);
			const matches = tagMatch === 'all'
				? selectedTags.every((tag) => questionTags.has(tag))
				: selectedTags.some((tag) => questionTags.has(tag));
			if (!matches) {
				return false;
			}
		}
		return true;
	});
	filteredQuestions.sort((left, right) =>
		(right.createdAt || '').localeCompare(left.createdAt || ''),
	);
	return {
		questions: filteredQuestions.slice((page - 1) * limit, page * limit),
		total: filteredQuestions.length,
	};
}

async function listTags(organizationId, topic) {
	const questions = await scanQuestions(topic, organizationId);
	return [
		...new Set(
			questions.flatMap((question) => question.tags || []),
		),
	].sort((left, right) => left.localeCompare(right));
}

async function listTopics(organizationId) {
	const questions = await scanQuestions(undefined, organizationId);
	return [
		...new Set(
			questions
				.map((question) => question.topic?.trim().toLowerCase())
				.filter(Boolean),
		),
	].sort((left, right) => left.localeCompare(right));
}

async function findById(id, organizationId) {
	const result = await documentClient.send(
		new GetCommand({
			TableName: tableName(),
			Key: { questionId: id.toLowerCase() },
			ConsistentRead: true,
		}),
	);
	const question = toQuestion(result.Item);
	if (
		!question ||
		(organizationId === null && question.organizationId) ||
		(organizationId && question.organizationId !== organizationId)
	) {
		return null;
	}
	return question;
}

async function findByIds(ids, organizationId) {
	return Promise.all(ids.map((id) => findById(id, organizationId)));
}

async function update(id, updates, organizationId) {
	const existing = await findById(id, organizationId);
	if (!existing) {
		return null;
	}
	const validated = questionSchema.parse({
		text: Object.hasOwn(updates, 'text') ? updates.text : existing.text,
		options: Object.hasOwn(updates, 'options') ? updates.options : existing.options,
		correctIndex: Object.hasOwn(updates, 'correctIndex')
			? updates.correctIndex
			: existing.correctIndex,
		topic: Object.hasOwn(updates, 'topic') ? updates.topic : existing.topic,
		tags: Object.hasOwn(updates, 'tags') ? updates.tags : existing.tags,
		createdBy: existing.createdBy,
		createdByName: existing.createdByName,
		organizationId: existing.organizationId,
	});
	const entries = Object.entries(validated).filter(
		([key, value]) =>
			key !== 'createdBy' &&
			key !== 'createdByName' &&
			key !== 'organizationId' &&
			value !== undefined,
	);
	const ExpressionAttributeNames = { '#questionId': 'questionId' };
	const ExpressionAttributeValues = { ':updatedAt': new Date().toISOString(), ':one': 1 };
	const assignments = entries.map(([key, value], index) => {
		ExpressionAttributeNames[`#field${index}`] = key;
		ExpressionAttributeValues[`:value${index}`] = value;
		return `#field${index} = :value${index}`;
	});
	ExpressionAttributeNames['#updatedAt'] = 'updatedAt';
	ExpressionAttributeNames['#version'] = '__v';
	let ConditionExpression = 'attribute_exists(#questionId)';
	if (organizationId === null) {
		ExpressionAttributeNames['#organizationId'] = 'organizationId';
		ConditionExpression += ' AND attribute_not_exists(#organizationId)';
	} else if (organizationId) {
		ExpressionAttributeNames['#organizationId'] = 'organizationId';
		ExpressionAttributeValues[':organizationId'] = organizationId;
		ConditionExpression += ' AND #organizationId = :organizationId';
	}

	try {
		const result = await documentClient.send(
			new UpdateCommand({
				TableName: tableName(),
				Key: { questionId: id.toLowerCase() },
				UpdateExpression: `SET ${assignments.join(', ')}, #updatedAt = :updatedAt, #version = #version + :one`,
				ConditionExpression,
				ExpressionAttributeNames,
				ExpressionAttributeValues,
				ReturnValues: 'ALL_NEW',
			}),
		);
		return toQuestion(result.Attributes);
	} catch (error) {
		if (error.name === 'ConditionalCheckFailedException') {
			return null;
		}
		throw error;
	}
}

async function updateTags(id, tags, organizationId, expectedVersion) {
	const validatedTags = questionTagsSchema.parse(tags);
	const ExpressionAttributeNames = {
		'#questionId': 'questionId',
		'#tags': 'tags',
		'#updatedAt': 'updatedAt',
		'#version': '__v',
	};
	const ExpressionAttributeValues = {
		':tags': validatedTags,
		':updatedAt': new Date().toISOString(),
		':one': 1,
	};
	let ConditionExpression = 'attribute_exists(#questionId)';
	if (organizationId === null) {
		ExpressionAttributeNames['#organizationId'] = 'organizationId';
		ConditionExpression += ' AND attribute_not_exists(#organizationId)';
	} else if (organizationId) {
		ExpressionAttributeNames['#organizationId'] = 'organizationId';
		ExpressionAttributeValues[':organizationId'] = organizationId;
		ConditionExpression += ' AND #organizationId = :organizationId';
	}
	if (expectedVersion === undefined) {
		ConditionExpression += ' AND attribute_not_exists(#version)';
	} else {
		ExpressionAttributeValues[':expectedVersion'] = expectedVersion;
		ConditionExpression += ' AND #version = :expectedVersion';
	}

	try {
		const result = await documentClient.send(
			new UpdateCommand({
				TableName: tableName(),
				Key: { questionId: id.toLowerCase() },
				UpdateExpression:
					'SET #tags = :tags, #updatedAt = :updatedAt, #version = if_not_exists(#version, :zero) + :one',
				ConditionExpression,
				ExpressionAttributeNames,
				ExpressionAttributeValues: { ...ExpressionAttributeValues, ':zero': 0 },
				ReturnValues: 'ALL_NEW',
			}),
		);
		return toQuestion(result.Attributes);
	} catch (error) {
		if (error.name === 'ConditionalCheckFailedException') {
			return null;
		}
		throw error;
	}
}

async function deleteById(id, organizationId) {
	const names = { '#questionId': 'questionId' };
	let ConditionExpression = 'attribute_exists(#questionId)';
	const values = {};
	if (organizationId === null) {
		names['#organizationId'] = 'organizationId';
		ConditionExpression += ' AND attribute_not_exists(#organizationId)';
	} else if (organizationId) {
		names['#organizationId'] = 'organizationId';
		values[':organizationId'] = organizationId;
		ConditionExpression += ' AND #organizationId = :organizationId';
	}
	try {
		const result = await documentClient.send(
			new DeleteCommand({
				TableName: tableName(),
				Key: { questionId: id.toLowerCase() },
				ConditionExpression,
				ExpressionAttributeNames: names,
				...(Object.keys(values).length
					? { ExpressionAttributeValues: values }
					: {}),
				ReturnValues: 'ALL_OLD',
			}),
		);
		return toQuestion(result.Attributes);
	} catch (error) {
		if (error.name === 'ConditionalCheckFailedException') {
			return null;
		}
		throw error;
	}
}

module.exports = {
	countByTopic,
	create,
	createMany,
	deleteById,
	findAnswersByIds,
	findById,
	findByIds,
	findRandomByTopic,
	list,
	listTags,
	listTopics,
	updateTags,
	update,
};
