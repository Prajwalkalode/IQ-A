const assert = require('node:assert/strict');
const { after, beforeEach, describe, it } = require('node:test');
const {
	DeleteCommand,
	DynamoDBDocumentClient,
	GetCommand,
	PutCommand,
	UpdateCommand,
} = require('@aws-sdk/lib-dynamodb');
const { mockClient } = require('aws-sdk-client-mock');

process.env.AWS_REGION = 'ap-south-1';
process.env.REFRESH_TOKENS_TABLE = 'refresh-tokens-test';

const documentClientMock = mockClient(DynamoDBDocumentClient);
const refreshTokenRepository = require('../src/repositories/refreshTokenRepository');

beforeEach(() => {
	documentClientMock.reset();
});

after(() => {
	documentClientMock.restore();
});

describe('refresh token repository', () => {
	it('conditionally creates a hashed refresh session', async () => {
		documentClientMock.on(PutCommand).resolves({});
		const session = {
			sessionId: 'session-id',
			tokenHash: 'hashed-token',
			email: 'teacher@example.com',
			expiresAt: 1_800_000_000,
			createdAt: '2026-01-01T00:00:00.000Z',
			updatedAt: '2026-01-01T00:00:00.000Z',
		};

		await refreshTokenRepository.create(session);

		assert.deepEqual(documentClientMock.commandCalls(PutCommand)[0].args[0].input, {
			TableName: 'refresh-tokens-test',
			Item: session,
			ConditionExpression: 'attribute_not_exists(#sessionId)',
			ExpressionAttributeNames: { '#sessionId': 'sessionId' },
		});
	});

	it('reads the session consistently by ID', async () => {
		documentClientMock.on(GetCommand).resolves({ Item: { sessionId: 'session-id' } });

		assert.deepEqual(await refreshTokenRepository.findBySessionId('session-id'), {
			sessionId: 'session-id',
		});
		assert.deepEqual(documentClientMock.commandCalls(GetCommand)[0].args[0].input, {
			TableName: 'refresh-tokens-test',
			Key: { sessionId: 'session-id' },
			ConsistentRead: true,
		});
	});

	it('rotates only the currently active, unexpired token hash', async () => {
		documentClientMock.on(UpdateCommand).resolves({});

		await refreshTokenRepository.rotate({
			sessionId: 'session-id',
			currentTokenHash: 'old-hash',
			nextTokenHash: 'new-hash',
			now: 1_700_000_000,
			updatedAt: '2026-01-01T00:00:00.000Z',
		});

		assert.deepEqual(documentClientMock.commandCalls(UpdateCommand)[0].args[0].input, {
			TableName: 'refresh-tokens-test',
			Key: { sessionId: 'session-id' },
			UpdateExpression: 'SET #tokenHash = :nextTokenHash, #updatedAt = :updatedAt',
			ConditionExpression: '#tokenHash = :currentTokenHash AND #expiresAt > :now',
			ExpressionAttributeNames: {
				'#tokenHash': 'tokenHash',
				'#updatedAt': 'updatedAt',
				'#expiresAt': 'expiresAt',
			},
			ExpressionAttributeValues: {
				':nextTokenHash': 'new-hash',
				':currentTokenHash': 'old-hash',
				':updatedAt': '2026-01-01T00:00:00.000Z',
				':now': 1_700_000_000,
			},
		});
	});

	it('conditionally deletes only the matching refresh credential', async () => {
		documentClientMock.on(DeleteCommand).resolves({});

		await refreshTokenRepository.revoke({
			sessionId: 'session-id',
			tokenHash: 'current-hash',
		});

		assert.deepEqual(documentClientMock.commandCalls(DeleteCommand)[0].args[0].input, {
			TableName: 'refresh-tokens-test',
			Key: { sessionId: 'session-id' },
			ConditionExpression: '#tokenHash = :tokenHash',
			ExpressionAttributeNames: { '#tokenHash': 'tokenHash' },
			ExpressionAttributeValues: { ':tokenHash': 'current-hash' },
		});
	});
});
