const { createHash } = require('node:crypto');
const { ContainerClient } = require('@azure/storage-blob');
const { getParameter } = require('./ssmParameter');

function answerKeyBlobName(quizId, version) {
	return `${quizId}-answer-key-v${version}`;
}

async function uploadEncryptedAnswerKey(
	{ quizId, version, payload },
	{ getContainerSasUrl = getParameter, ContainerClientType = ContainerClient } = {},
) {
	const containerSasUrl = await getContainerSasUrl(
		'ANSWER_KEY_AZURE_BLOB_CONTAINER_SAS_URL_PARAMETER',
	);
	const parsedUrl = new URL(containerSasUrl);
	if (parsedUrl.protocol !== 'https:') {
		throw new Error('Azure Blob container SAS URL must use HTTPS');
	}

	const blobName = answerKeyBlobName(quizId, version);
	const blobClient = new ContainerClientType(containerSasUrl).getBlockBlobClient(blobName);
	const content = Buffer.from(payload, 'utf8');
	await blobClient.uploadData(content, {
		blobHTTPHeaders: { blobContentType: 'application/pgp-encrypted' },
		metadata: {
			quizid: quizId,
			answerkeyversion: String(version),
			sha256: createHash('sha256').update(content).digest('hex'),
		},
	});
	return blobName;
}

module.exports = { answerKeyBlobName, uploadEncryptedAnswerKey };
