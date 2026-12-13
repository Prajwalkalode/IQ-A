function normalize(value) {
	return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function validateSubmissionBody(body) {
	if (typeof body.quizId !== 'string' || !normalize(body.quizId)) {
		return 'quizId is required';
	}
	if (!Array.isArray(body.answers) || body.answers.length > 100) {
		return 'answers must be an array with at most 100 items';
	}

	const questionIds = new Set();
	for (const answer of body.answers) {
		if (
			!answer ||
			typeof answer !== 'object' ||
			Array.isArray(answer) ||
			typeof answer.questionId !== 'string' ||
			answer.questionId.length === 0 ||
			!(
				answer.selectedIndex === null ||
				(Number.isInteger(answer.selectedIndex) &&
					answer.selectedIndex >= 0 &&
					answer.selectedIndex <= 5)
			)
		) {
			return 'Each answer must include a questionId and a selectedIndex from 0 to 5 or null';
		}
		if (questionIds.has(answer.questionId)) {
			return 'Duplicate questionIds are not allowed';
		}
		questionIds.add(answer.questionId);
	}

	return null;
}

module.exports = { normalize, validateSubmissionBody };
