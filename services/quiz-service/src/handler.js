const serverlessExpress = require('@codegenie/serverless-express');
const app = require('./app');
const { processRecords } = require('./services/answerKeyStreamHandler');
const proxy = serverlessExpress({ app });

exports.handler = async function handler(event, context) {
	if (Array.isArray(event.Records)) {
		return processRecords(event);
	}
	return proxy(event, context);
};