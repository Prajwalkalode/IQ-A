const serverlessExpress = require('@codegenie/serverless-express');
const app = require('./app');
const { processRecords } = require('./services/answerKeyStreamHandler');
const { processQueueRecords } = require('./services/answerKeyQueueHandler');
const proxy = serverlessExpress({ app });

exports.handler = async function handler(event, context) {
	if (event.Records?.[0]?.eventSource === 'aws:dynamodb') {
		return processRecords(event);
	}
	if (event.Records?.[0]?.eventSource === 'aws:sqs') {
		return processQueueRecords(event);
	}
	return proxy(event, context);
};