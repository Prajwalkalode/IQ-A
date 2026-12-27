const assert = require('node:assert/strict');
const { GetParameterCommand, SSMClient } = require('@aws-sdk/client-ssm');
const { mockClient } = require('aws-sdk-client-mock');
const { it } = require('node:test');

process.env.AWS_REGION = 'ap-south-1';
process.env.ANSWER_KEY_SIGNING_PRIVATE_KEY_PARAMETER = '/test/signing-key';
process.env.ANSWER_KEY_SIGNING_PASSPHRASE_PARAMETER = '/test/signing-passphrase';
process.env.ANSWER_KEY_AZURE_ENCRYPTION_PUBLIC_KEY_PARAMETER = '/test/azure-encryption-key';

const ssmMock = mockClient(SSMClient);
const { createEncryptedAnswerKey } = require('../src/services/answerKeyCrypto');

it('signs and encrypts versioned answer data using keys fetched from SSM', async () => {
	const openpgp = await import('openpgp');
	const signingPassphrase = 'test-signing-passphrase';
	const encryptionPassphrase = 'test-encryption-passphrase';
	const signingKeys = await openpgp.generateKey({
		type: 'ecc',
		curve: 'ed25519',
		userIDs: [{ name: 'Quiz answer-key signer' }],
		passphrase: signingPassphrase,
	});
	const encryptionKeys = await openpgp.generateKey({
		type: 'ecc',
		curve: 'curve25519',
		userIDs: [{ name: 'Azure answer-key recipient' }],
		passphrase: encryptionPassphrase,
	});
	const parameters = new Map([
		[process.env.ANSWER_KEY_SIGNING_PRIVATE_KEY_PARAMETER, signingKeys.privateKey],
		[process.env.ANSWER_KEY_SIGNING_PASSPHRASE_PARAMETER, signingPassphrase],
		[
			process.env.ANSWER_KEY_AZURE_ENCRYPTION_PUBLIC_KEY_PARAMETER,
			encryptionKeys.publicKey,
		],
	]);
	ssmMock.reset();
	ssmMock.on(GetParameterCommand).callsFake(({ Name }) => ({
		Parameter: { Value: parameters.get(Name) },
	}));

	try {
		const armoredPayload = await createEncryptedAnswerKey({
			quizId: 'math-quiz',
			version: 3,
			answers: [
				{ _id: 'a'.repeat(24), correctIndex: 1 },
				{ _id: 'b'.repeat(24), correctIndex: 0 },
			],
		});
		assert.equal(typeof armoredPayload, 'string');
		assert.ok(!armoredPayload.includes('"correctIndex"'));

		const encryptedMessage = await openpgp.readMessage({ armoredMessage: armoredPayload });
		const azurePrivateKey = await openpgp.decryptKey({
			privateKey: await openpgp.readPrivateKey({ armoredKey: encryptionKeys.privateKey }),
			passphrase: encryptionPassphrase,
		});
		const awsSigningPublicKey = await openpgp.readKey({
			armoredKey: signingKeys.publicKey,
		});
		const decrypted = await openpgp.decrypt({
			message: encryptedMessage,
			decryptionKeys: azurePrivateKey,
			verificationKeys: awsSigningPublicKey,
			format: 'utf8',
		});

		assert.deepEqual(JSON.parse(decrypted.data), {
			schemaVersion: 1,
			quizId: 'math-quiz',
			answerKeyVersion: 3,
			createdAt: JSON.parse(decrypted.data).createdAt,
			answers: [
				{ questionId: 'a'.repeat(24), correctIndex: 1 },
				{ questionId: 'b'.repeat(24), correctIndex: 0 },
			],
		});
		assert.equal(await decrypted.signatures[0].verified, true);
		assert.equal(ssmMock.commandCalls(GetParameterCommand).length, 3);
		assert.ok(
			ssmMock.commandCalls(GetParameterCommand).every(
				({ args }) => args[0].input.WithDecryption === true,
			),
		);
	} finally {
		ssmMock.reset();
	}
});
