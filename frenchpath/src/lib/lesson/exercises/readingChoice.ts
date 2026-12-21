import type { ExerciseResponse } from '$lib/lesson/engine';

/**
 * Updates one question's selected option within a multi-question reading passage.
 * Preserves previously answered questions in `nextSelected` while returning a non-null
 * `ExerciseResponse` only once every question in `[0, questionCount)` has a selection.
 */
export function applyReadingChoice(
	currentSelected: readonly number[],
	qIndex: number,
	optionIndex: number,
	questionCount: number
): { nextSelected: number[]; response: Extract<ExerciseResponse, { type: 'reading' }> | null } {
	const nextSelected = [...currentSelected];
	while (nextSelected.length < questionCount) nextSelected.push(-1);
	nextSelected[qIndex] = optionIndex;
	const complete =
		questionCount > 0 && nextSelected.slice(0, questionCount).every((idx) => idx >= 0);
	return {
		nextSelected,
		response: complete ? { type: 'reading', selectedIndices: nextSelected } : null
	};
}
