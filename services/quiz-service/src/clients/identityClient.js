const { resolveServiceUrl } = require('./serviceUrl');

class IdentityServiceError extends Error {
	constructor(message, cause) {
		super(message, { cause });
		this.name = 'IdentityServiceError';
		this.upstream = true;
	}
}

async function verifyStudentEmails(emails, authorization, organizationId) {
	if (!authorization) {
		throw new IdentityServiceError('Authorization header is missing');
	}

	const baseUrl = await resolveServiceUrl(
		'IDENTITY_SERVICE_URL',
		'IDENTITY_SERVICE_URL_PARAMETER',
		IdentityServiceError,
	);

	let response;
	try {
		response = await fetch(`${baseUrl}/auth/students/verify`, {
			method: 'POST',
			headers: {
				authorization,
				'content-type': 'application/json',
			},
			body: JSON.stringify({
				studentEmails: emails,
				...(organizationId
					? { organizationId }
					: { scope: 'global' }),
			}),
			signal: AbortSignal.timeout(5000),
		});
	} catch (error) {
		throw new IdentityServiceError('Identity service request failed', error);
	}

	if (!response.ok) {
		throw new IdentityServiceError(`Identity service returned ${response.status}`);
	}

	let result;
	try {
		result = await response.json();
	} catch (error) {
		throw new IdentityServiceError('Identity service returned invalid JSON', error);
	}
	if (
		!result ||
		!Array.isArray(result.registeredEmails) ||
		result.registeredEmails.some((email) => typeof email !== 'string')
	) {
		throw new IdentityServiceError('Identity service returned an invalid response');
	}

	return result.registeredEmails;
}

async function resolveTeacherNames(emails, organizationId) {
	if (!emails.length) {
		return [];
	}
	const baseUrl = await resolveServiceUrl(
		'IDENTITY_SERVICE_URL',
		'IDENTITY_SERVICE_URL_PARAMETER',
		IdentityServiceError,
	);
	let response;
	try {
		response = await fetch(`${baseUrl}/auth/teachers/resolve`, {
			method: 'POST',
			headers: {
				'x-internal-key': process.env.INTERNAL_API_KEY,
				'content-type': 'application/json',
			},
			body: JSON.stringify({
				emails,
				...(organizationId ? { organizationId } : {}),
			}),
			signal: AbortSignal.timeout(5000),
		});
	} catch (error) {
		throw new IdentityServiceError('Identity service request failed', error);
	}
	if (!response.ok) {
		throw new IdentityServiceError(`Identity service returned ${response.status}`);
	}
	let result;
	try {
		result = await response.json();
	} catch (error) {
		throw new IdentityServiceError('Identity service returned invalid JSON', error);
	}
	if (!result || !Array.isArray(result.teachers)) {
		throw new IdentityServiceError('Identity service returned an invalid response');
	}
	return result.teachers;
}

async function resolveGroupMembers(groupIds, organizationId) {
	const baseUrl = await resolveServiceUrl(
		'IDENTITY_SERVICE_URL',
		'IDENTITY_SERVICE_URL_PARAMETER',
		IdentityServiceError,
	);
	let response;
	try {
		response = await fetch(`${baseUrl}/auth/groups/internal/members`, {
			method: 'POST',
			headers: {
				'x-internal-key': process.env.INTERNAL_API_KEY,
				'content-type': 'application/json',
			},
			body: JSON.stringify({ groupIds, organizationId }),
			signal: AbortSignal.timeout(5000),
		});
	} catch (error) {
		throw new IdentityServiceError('Identity service request failed', error);
	}
	if (!response.ok) {
		const error = new IdentityServiceError(`Identity service returned ${response.status}`);
		error.status = response.status;
		throw error;
	}
	let result;
	try {
		result = await response.json();
	} catch (error) {
		throw new IdentityServiceError('Identity service returned invalid JSON', error);
	}
	if (
		!result ||
		!Array.isArray(result.studentEmails) ||
		result.studentEmails.some((email) => typeof email !== 'string')
	) {
		throw new IdentityServiceError('Identity service returned an invalid response');
	}
	return result.studentEmails;
}

module.exports = { resolveGroupMembers, resolveTeacherNames, verifyStudentEmails };
