const serverlessExpress = require('@codegenie/serverless-express');
const app = require('./app');
const proxy = serverlessExpress({ app });

exports.handler = async function handler(event, context) {
	return proxy(event, context);
};