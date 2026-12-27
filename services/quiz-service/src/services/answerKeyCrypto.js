const { getParameter } = require('./ssmParameter');

let openpgpModule;

async function getOpenPgp() {
	openpgpModule ||= import('openpgp');
	return openpgpModule;
}

async function createEncryptedAnswerKey({ quizId, version, answers }) {
	const [armoredSigningKey, signingPassphrase, armoredEncryptionKey] = await Promise.all([
		getParameter('ANSWER_KEY_SIGNING_PRIVATE_KEY_PARAMETER'),
		getParameter('ANSWER_KEY_SIGNING_PASSPHRASE_PARAMETER'),
		getParameter('ANSWER_KEY_AZURE_ENCRYPTION_PUBLIC_KEY_PARAMETER'),
	]);
	const openpgp = await getOpenPgp();
	const [encryptedSigningKey, encryptionKey] = await Promise.all([
		openpgp.readPrivateKey({ armoredKey: armoredSigningKey }),
		openpgp.readKey({ armoredKey: armoredEncryptionKey }),
	]);
	const signingKey = await openpgp.decryptKey({
		privateKey: encryptedSigningKey,
		passphrase: signingPassphrase,
	});
	const payload = {
		schemaVersion: 1,
		quizId,
		answerKeyVersion: version,
		createdAt: new Date().toISOString(),
		answers: answers.map(({ _id, correctIndex }) => ({
			questionId: _id,
			correctIndex,
		})),
	};
	const message = await openpgp.createMessage({
		text: JSON.stringify(payload),
	});

	return openpgp.encrypt({
		message,
		encryptionKeys: encryptionKey,
		signingKeys: signingKey,
		format: 'armored',
	});
}

module.exports = { createEncryptedAnswerKey };
