const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { it } = require('node:test');
const {
	answerKeyBlobName,
	uploadEncryptedAnswerKey,
} = require('../src/services/azureBlobClient');

it('creates a versioned encrypted blob in the configured private container', async () => {
	const uploads = [];
	let configuredParameter;
	class FakeContainerClient {
		constructor(containerSasUrl) {
			assert.equal(containerSasUrl, 'https://storage.example.test/answer-keys?sig=secret');
		}

		getBlockBlobClient(blobName) {
			return {
				uploadData: async (content, options) => uploads.push({
					blobName,
					content,
					options,
				}),
			};
		}
	}

	const payload = '-----BEGIN PGP MESSAGE-----\nencrypted\n';
	const blobName = await uploadEncryptedAnswerKey(
		{ quizId: 'math-quiz', version: 2, payload },
		{
			ContainerClientType: FakeContainerClient,
			getContainerSasUrl: async (environmentVariable) => {
				configuredParameter = environmentVariable;
				return 'https://storage.example.test/answer-keys?sig=secret';
			},
		},
	);

	assert.equal(configuredParameter, 'ANSWER_KEY_AZURE_BLOB_CONTAINER_SAS_URL_PARAMETER');
	assert.equal(answerKeyBlobName('math-quiz', 2), 'math-quiz-answer-key-v2');
	assert.equal(blobName, 'math-quiz-answer-key-v2');
	assert.equal(uploads.length, 1);
	assert.equal(uploads[0].content.toString('utf8'), payload);
	assert.equal(
		uploads[0].options.blobHTTPHeaders.blobContentType,
		'application/pgp-encrypted',
	);
	assert.deepEqual(uploads[0].options.metadata, {
		quizid: 'math-quiz',
		answerkeyversion: '2',
		sha256: createHash('sha256').update(payload).digest('hex'),
	});
});

it('rejects a non-TLS Azure container URL', async () => {
	await assert.rejects(
		uploadEncryptedAnswerKey(
			{ quizId: 'math-quiz', version: 1, payload: 'encrypted' },
			{
				getContainerSasUrl: async () => 'http://storage.example.test/answer-keys?sig=secret',
			},
		),
		/Azure Blob container SAS URL must use HTTPS/,
	);
});
