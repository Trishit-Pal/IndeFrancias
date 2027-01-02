// Converts missed objective lesson/checkpoint exercises into bounded MistakeRecord writes.
import type { Exercise } from '../content/schema';
import type { CefrLevel, MistakeRecord, MistakeSource } from '../db/schema';
import { recordMistake } from '../db/repositories/mistakes';
import type { ExerciseResponse } from '../lesson/engine';

/**
 * Extracts a compact wrong-answer summary for objectively graded exercises.
 * Returns null for self-assessed (`productive`) or mic-scored (`speak`) exercises
 * so the Mistake Inbox stays focused on cleanly retryable items.
 */
export function summarizeWrongAnswer(
	exercise: Exercise,
	response: ExerciseResponse
): string | null {
	switch (response.type) {
		case 'mcq':
			if (exercise.type !== 'mcq') return null;
			return exercise.options[response.selectedIndex] ?? String(response.selectedIndex);
		case 'cloze':
		case 'dictation':
		case 'translation':
		case 'conjugation':
		case 'listening':
			return response.text.trim();
		case 'reorder':
			return response.words.join(' ').trim();
		case 'gender':
			return response.choice;
		case 'matching':
			return response.pairs.map((p) => `${p.left} -> ${p.right}`).join('; ');
		case 'reading':
			return response.selectedIndices.map((idx) => String(idx)).join(',');
		case 'productive':
		case 'speak':
			return null;
	}
}

export async function recordObjectiveMistake(input: {
	source: MistakeSource;
	unitId: string;
	cefrLevel: CefrLevel;
	exercise: Exercise;
	response: ExerciseResponse;
	rubricRuleIds?: readonly string[];
	now?: number;
}): Promise<MistakeRecord | null> {
	const wrongAnswer = summarizeWrongAnswer(input.exercise, input.response);
	if (wrongAnswer === null) return null;
	return recordMistake({
		source: input.source,
		unitId: input.unitId,
		exerciseId: input.exercise.id,
		exerciseType: input.exercise.type,
		cefrLevel: input.cefrLevel,
		lastWrongAnswer: wrongAnswer,
		rubricRuleIds: input.rubricRuleIds,
		now: input.now
	});
}
