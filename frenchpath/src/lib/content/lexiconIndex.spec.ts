import { describe, it, expect } from 'vitest';
import {
	buildLexiconEntries,
	filterLexiconEntries,
	loadLearnedLexicon,
	normalizeLexiconQuery,
	unitIdFromSrsCardId
} from './lexiconIndex';
import { loadUnit } from './loader';
import type { SrsCard } from '$lib/db/schema';

function makeSrsCard(
	unitId: string,
	contentId: string,
	stability = 25,
	state = 2,
	reps = 5
): SrsCard {
	return {
		cardId: `${unitId}:${contentId}`,
		contentId,
		cefrLevel: 'A1',
		skill: 'reading',
		due: new Date(),
		stability,
		difficulty: 5,
		elapsed_days: 1,
		scheduled_days: 5,
		learning_steps: 0,
		reps,
		lapses: 0,
		state,
		schedulerVersion: '5'
	};
}

describe('normalizeLexiconQuery & unitIdFromSrsCardId', () => {
	it('strips French diacritics and lowercases queries', () => {
		expect(normalizeLexiconQuery('Café')).toBe('cafe');
		expect(normalizeLexiconQuery('  Garçon  ')).toBe('garcon');
		expect(normalizeLexiconQuery('où')).toBe('ou');
	});

	it('extracts unitId from namespaced srsCardId', () => {
		expect(unitIdFromSrsCardId('a1-unit-01:c1')).toBe('a1-unit-01');
		expect(unitIdFromSrsCardId('malformed')).toBeNull();
	});
});

describe('lexiconIndex', () => {
	it('builds learned entries with maturity stages and filters diacritic-insensitively', async () => {
		const unit = await loadUnit('a1-unit-01');
		const firstCard = unit.cards[0]!;
		const srs = [makeSrsCard(unit.id, firstCard.id, 30, 2, 6)];

		const learned = await loadLearnedLexicon(srs, 'hi');
		expect(learned).toHaveLength(1);
		expect(learned[0]!.french).toBe(firstCard.french);
		expect(learned[0]!.stage).toBe('mature');

		const allInUnit = buildLexiconEntries([unit], 'en', srs, false);
		expect(allInUnit.length).toBe(unit.cards.length);

		const asciiQuery = normalizeLexiconQuery(firstCard.french);
		const matched = filterLexiconEntries(allInUnit, { query: asciiQuery, cefrLevel: 'A1' });
		expect(matched.some((e) => e.id === `${unit.id}:${firstCard.id}`)).toBe(true);

		const wrongLevel = filterLexiconEntries(allInUnit, { query: asciiQuery, cefrLevel: 'B2' });
		expect(wrongLevel).toHaveLength(0);
	});
});
