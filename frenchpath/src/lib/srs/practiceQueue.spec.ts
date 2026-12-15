import { describe, expect, it } from 'vitest';
import type { SrsCard } from '../db/schema';
import { createSrsCard } from './fsrs';
import { selectTrickyCards } from './practiceQueue';

function card(id: string, patch: Partial<SrsCard> = {}): SrsCard {
	return {
		...createSrsCard({ cardId: id, contentId: id, cefrLevel: 'A1', skill: 'reading' }),
		...patch
	};
}

describe('selectTrickyCards', () => {
	it('puts the most forgotten cards first', () => {
		const picked = selectTrickyCards([
			card('a', { lapses: 1 }),
			card('b', { lapses: 4 }),
			card('c', { lapses: 2 })
		]);
		expect(picked.map((c) => c.cardId)).toEqual(['b', 'c', 'a']);
	});

	it('breaks lapse ties by difficulty, then by weaker stability', () => {
		const picked = selectTrickyCards([
			card('a', { lapses: 2, difficulty: 3, stability: 9 }),
			card('b', { lapses: 2, difficulty: 8, stability: 9 }),
			card('c', { lapses: 2, difficulty: 8, stability: 2 })
		]);
		expect(picked.map((c) => c.cardId)).toEqual(['c', 'b', 'a']);
	});

	it('caps the batch and never mutates its input', () => {
		const input = Array.from({ length: 15 }, (_, i) => card(`c${i}`, { lapses: i }));
		const copy = [...input];
		expect(selectTrickyCards(input)).toHaveLength(10);
		expect(selectTrickyCards(input, 3)).toHaveLength(3);
		expect(input).toEqual(copy);
	});

	it('returns nothing for no cards or a zero limit', () => {
		expect(selectTrickyCards([])).toEqual([]);
		expect(selectTrickyCards([card('a')], 0)).toEqual([]);
	});
});
