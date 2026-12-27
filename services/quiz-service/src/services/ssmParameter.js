const { GetParameterCommand, SSMClient } = require('@aws-sdk/client-ssm');

const ssmClient = new SSMClient({});

async function getParameter(parameterEnvironmentVariable) {
	const parameterName = process.env[parameterEnvironmentVariable];
	if (!parameterName) {
		throw new Error(`${parameterEnvironmentVariable} is not configured`);
	}

	const result = await ssmClient.send(
		new GetParameterCommand({
			Name: parameterName,
			WithDecryption: true,
		}),
	);
	if (typeof result.Parameter?.Value !== 'string' || !result.Parameter.Value) {
		throw new Error(`SSM parameter configured by ${parameterEnvironmentVariable} is empty`);
	}
	return result.Parameter.Value;
}

module.exports = { getParameter };
