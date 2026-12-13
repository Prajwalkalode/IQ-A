const SCORE_VISIBILITY_WINDOW_MS = 24 * 60 * 60 * 1000;

function percentage(score, total) {
	return total === 0 ? null : Math.round((score / total) * 100);
}

function isWithinScoreVisibilityWindow(submittedAt, now = Date.now()) {
	const submittedAtTime = Date.parse(submittedAt);
	return (
		Number.isFinite(submittedAtTime) &&
		submittedAtTime <= now &&
		now - submittedAtTime < SCORE_VISIBILITY_WINDOW_MS
	);
}

function gradeAnswers(assignedIds, answersById, answerKey) {
	const correctIndices = new Map(
		answerKey.map(({ _id, correctIndex }) => [String(_id), correctIndex]),
	);
	const results = [];
	let score = 0;
	let voided = 0;

	for (const questionId of assignedIds) {
		const correctIndex = correctIndices.get(questionId);
		if (correctIndex === undefined) {
			voided += 1;
			continue;
		}
		const selectedIndex = answersById.has(questionId)
			? answersById.get(questionId)
			: null;
		const isCorrect = selectedIndex === correctIndex;
		if (isCorrect) score += 1;
		results.push({ questionId, selectedIndex, correctIndex, isCorrect });
	}

	return { results, score, voided, total: results.length };
}

module.exports = {
	gradeAnswers,
	isWithinScoreVisibilityWindow,
	percentage,
};
