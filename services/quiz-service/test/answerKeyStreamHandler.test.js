const assert = require('node:assert/strict');
const { it } = require('node:test');
const { processRecords } = require('../src/services/answerKeyStreamHandler');

it('uploads and marks inserted answer-key versions, ignoring unrelated stream records', async () => {
	const uploaded = [];
	const marked = [];

	await processRecords({
		Records: [
			{
				eventSource: 'aws:dynamodb',
				eventName: 'INSERT',
				dynamodb: {
					NewImage: {
						quizId: { S: 'math-quiz' },
						version: { N: '2' },
						payload: { S: 'armored-payload' },
					},
				},
			},
			{
				eventSource: 'aws:dynamodb',
				eventName: 'MODIFY',
				dynamodb: { NewImage: {} },
			},
		],
	}, {
		upload: async (input) => uploaded.push(input),
		mark: async (...input) => marked.push(input),
	});

	assert.deepEqual(uploaded, [{
		quizId: 'math-quiz',
		version: 2,
		payload: 'armored-payload',
	}]);
	assert.deepEqual(marked, [['math-quiz', 2]]);
});

it('leaves a failed delivery unmarked so the stream retries it', async () => {
	let marked = false;
	await assert.rejects(
		processRecords({
			Records: [{
				eventSource: 'aws:dynamodb',
				eventName: 'INSERT',
				dynamodb: {
					NewImage: {
						quizId: { S: 'math-quiz' },
						version: { N: '1' },
						payload: { S: 'armored-payload' },
					},
				},
			}],
		}, {
			upload: async () => {
				throw new Error('Azure unavailable');
			},
			mark: async () => {
				marked = true;
			},
		}),
		/Azure unavailable/,
	);
	assert.equal(marked, false);
});
