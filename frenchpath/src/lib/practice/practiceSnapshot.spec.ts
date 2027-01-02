import { describe, it, expect, beforeEach } from 'vitest';
import { resetDatabase } from '../db/db';
import { putCards } from '../db/repositories/srs';
import { getMistake, putMistake } from '../db/repositories/mistakes';
import { putProgress } from '../db/repositories/progress';
import { saveSettings } from '../db/repositories/settings';
import { createSrsCard } from '../srs/fsrs';
import { loadUnit, totalSyllabusWordCount } from '../content/loader';
import {
	buildMistakeRetryDeck,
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

	it('includes unresolved mistakes newest-first in the snapshot and resolves playable retry items', async () => {
		const unit = await loadUnit(STARTER_DRILL_UNIT_ID);
		const firstExercise = unit.exercises[0]!;
		await putMistake({
			id: `${unit.id}::${firstExercise.id}`,
			source: 'lesson',
			unitId: unit.id,
			exerciseId: firstExercise.id,
			exerciseType: firstExercise.type,
			cefrLevel: unit.cefrLevel,
			lastWrongAnswer: 'wrong',
			rubricRuleIds: [],
			missCount: 1,
			lastMissedAt: 2_000,
			resolvedAt: null
		});
		await putMistake({
			id: `${unit.id}::cleared`,
			source: 'lesson',
			unitId: unit.id,
			exerciseId: 'cleared',
			exerciseType: 'mcq',
			cefrLevel: unit.cefrLevel,
			lastWrongAnswer: 'old',
			rubricRuleIds: [],
			missCount: 1,
			lastMissedAt: 3_000,
			resolvedAt: 4_000
		});

		const snapshot = await loadPracticeSnapshot();
		expect(snapshot.activeMistakes).toHaveLength(1);
		expect(snapshot.activeMistakes[0]?.exerciseId).toBe(firstExercise.id);

		const deck = await buildMistakeRetryDeck(snapshot.activeMistakes, 'en');
		expect(deck).toHaveLength(1);
		expect(deck[0]?.exercise.id).toBe(firstExercise.id);
		expect(deck[0]?.unitTitle).toBe(unit.title);
	});

	it('filters active mistakes to unlocked units while preserving locked records in IndexedDB', async () => {
		const b2Unit = await loadUnit('b2-unit-01');
		const b2Exercise = b2Unit.exercises[0]!;
		const mistakeId = `${b2Unit.id}::${b2Exercise.id}`;

		await saveSettings({ placedLevel: 'B2' });
		await putMistake({
			id: mistakeId,
			source: 'lesson',
			unitId: b2Unit.id,
			exerciseId: b2Exercise.id,
			exerciseType: b2Exercise.type,
			cefrLevel: b2Unit.cefrLevel,
			lastWrongAnswer: 'wrong b2 answer',
			rubricRuleIds: [],
			missCount: 1,
			lastMissedAt: 5_000,
			resolvedAt: null
		});

		// Unlocked when placed at B2.
		const unlockedSnap = await loadPracticeSnapshot();
		expect(unlockedSnap.activeMistakes.map((m) => m.id)).toEqual([mistakeId]);

		// Resetting placement locks B2; Mistake Inbox hides the locked item without deleting it.
		await saveSettings({ placedLevel: undefined });
		const lockedSnap = await loadPracticeSnapshot();
		expect(lockedSnap.activeMistakes).toEqual([]);
		expect(await getMistake(mistakeId)).toBeDefined();

		// Re-unlocking B2 surfaces the intact mistake record again.
		await saveSettings({ placedLevel: 'B2' });
		const restoredSnap = await loadPracticeSnapshot();
		expect(restoredSnap.activeMistakes.map((m) => m.id)).toEqual([mistakeId]);

		// Sequential unit completion also unlocks the next unit's mistakes via progressById.
		await saveSettings({ placedLevel: undefined });
		const a1u2 = await loadUnit('a1-unit-02');
		const a1u2Ex = a1u2.exercises[0]!;
		const a1u2MistakeId = `${a1u2.id}::${a1u2Ex.id}`;
		await putMistake({
			id: a1u2MistakeId,
			source: 'lesson',
			unitId: a1u2.id,
			exerciseId: a1u2Ex.id,
			exerciseType: a1u2Ex.type,
			cefrLevel: a1u2.cefrLevel,
			lastWrongAnswer: 'wrong a1u2',
			rubricRuleIds: [],
			missCount: 1,
			lastMissedAt: 6_000,
			resolvedAt: null
		});
		expect((await loadPracticeSnapshot()).activeMistakes).toEqual([]);

		await putProgress({
			lessonId: 'a1-unit-01',
			status: 'completed',
			score: 100,
			attempts: 1,
			lastVisited: 7_000,
			cefrLevel: 'A1'
		});
		expect((await loadPracticeSnapshot()).activeMistakes.map((m) => m.id)).toEqual([a1u2MistakeId]);
	});
});
