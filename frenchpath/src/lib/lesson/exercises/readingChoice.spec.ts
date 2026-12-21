import { describe, it, expect } from 'vitest';
import { applyReadingChoice } from './readingChoice';

describe('applyReadingChoice', () => {
	it('preserves question 1 selection while response stays null until all questions are answered', () => {
		const step1 = applyReadingChoice([], 0, 2, 2);
		expect(step1.nextSelected).toEqual([2, -1]);
		expect(step1.response).toBeNull();

		const step2 = applyReadingChoice(step1.nextSelected, 1, 3, 2);
		expect(step2.nextSelected).toEqual([2, 3]);
		expect(step2.response).toEqual({ type: 'reading', selectedIndices: [2, 3] });
	});

	it('allows answering out of order and changing an earlier answer before submission', () => {
		const first = applyReadingChoice([], 2, 1, 3);
		expect(first.response).toBeNull();

		const second = applyReadingChoice(first.nextSelected, 0, 0, 3);
		expect(second.response).toBeNull();

		const third = applyReadingChoice(second.nextSelected, 1, 3, 3);
		expect(third.response).toEqual({ type: 'reading', selectedIndices: [0, 3, 1] });

		const revised = applyReadingChoice(third.nextSelected, 0, 2, 3);
		expect(revised.response).toEqual({ type: 'reading', selectedIndices: [2, 3, 1] });
	});
});
