import { describe, it, expect, beforeEach } from 'vitest';
import { resetDatabase } from '../db/db';
import { putCards } from '../db/repositories/srs';
import { saveSettings } from '../db/repositories/settings';
import { createSrsCard } from '../srs/fsrs';
import { loadUnit, totalSyllabusWordCount } from '../content/loader';
import {
	buildQuickDrillDeck,
	loadPracticeSnapshot,
	QUICK_DRILL_BATCH,
	STARTER_DRILL_UNIT_ID
} from './practiceSnapshot';

beforeEach(async () => {
	await resetDatabase();
});

describe('practiceSnapshot', () => {
	it('computes dynamic totalWords from manifest and returns empty trickyPool on Day 1', async () => {
		const snapshot = await loadPracticeSnapshot();
		const manifestTotal = totalSyllabusWordCount();

		expect(manifestTotal).toBeGreaterThan(700);
		expect(snapshot.totalWords).toBe(manifestTotal);
		expect(snapshot.learnedCards).toBe(0);
		expect(snapshot.learnedPct).toBe(0);
		expect(snapshot.trickyPool).toEqual([]);
	});

	it('prioritizes tricky learned cards and preserves user settings', async () => {
		await saveSettings({ nativeLanguage: 'mr', difficultyTier: 'easy' });
		const easyCard = {
			...createSrsCard({
				cardId: 'a1-unit-01:bonjour',
				contentId: 'bonjour',
				cefrLevel: 'A1',
				skill: 'reading'
			}),
			lapses: 0,
			difficulty: 2
		};
		const trickyCard = {
			...createSrsCard({
				cardId: 'a1-unit-01:merci',
				contentId: 'merci',
				cefrLevel: 'A1',
				skill: 'reading'
			}),
			lapses: 4,
			difficulty: 8
		};
		await putCards([easyCard, trickyCard]);

		const snapshot = await loadPracticeSnapshot();
		expect(snapshot.learnedCards).toBe(2);
		expect(snapshot.nativeLanguage).toBe('mr');
		expect(snapshot.difficultyTier).toBe('easy');
		expect(snapshot.trickyPool.map((c) => c.cardId)).toEqual([
			'a1-unit-01:merci',
			'a1-unit-01:bonjour'
		]);
	});

	it('falls back to A1 Unit 1 starter cards when no learned cards exist', async () => {
		const deck = await buildQuickDrillDeck([], 'hi');
		expect(deck.source).toBe('starter');
		expect(deck.items.length).toBeGreaterThan(0);
		expect(deck.items.length).toBeLessThanOrEqual(QUICK_DRILL_BATCH);
		expect(deck.items[0]?.card.french.length).toBeGreaterThan(0);
	});

	it('builds a learned deck from trickyPool without mutating SRS cards', async () => {
		const starter = await loadUnit(STARTER_DRILL_UNIT_ID);
		const first = starter.cards[0]!;
		const cardId = `${starter.id}:${first.id}`;
		const card = createSrsCard({
			cardId,
			contentId: first.id,
			cefrLevel: first.cefrLevel,
			skill: 'reading'
		});
		await putCards([card]);

		const snapshot = await loadPracticeSnapshot();
		const deck = await buildQuickDrillDeck(snapshot.trickyPool, 'en');
		expect(deck.source).toBe('learned');
		expect(deck.items).toHaveLength(1);
		expect(deck.items[0]?.key).toBe(cardId);
		expect(deck.items[0]?.card.french).toBe(first.french);
	});
});
