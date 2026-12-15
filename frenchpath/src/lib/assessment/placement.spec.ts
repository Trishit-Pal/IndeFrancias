import { describe, it, expect, beforeEach } from 'vitest';
import 'fake-indexeddb/auto';
import {
	BAND_PASS_THRESHOLD,
	PLACEMENT_BANDS,
	QUESTIONS_PER_BAND,
	applyPlacementLevel,
	evaluatePlacement,
	loadPlacementBand,
	shouldStopAfterBand,
	startingUnitIdForLevel
} from './placement';
import { progressRepo, resetDatabase, settingsRepo, srsRepo } from '$lib/db';

describe('evaluatePlacement', () => {
	it('keeps a beginner at A1 when A1 band is below threshold', () => {
		const out = evaluatePlacement([{ band: 'A1', correct: 1, total: 3, passed: false }]);
		expect(out.placedLevel).toBe('A1');
		expect(out.bandScores).toHaveLength(1);
		expect(shouldStopAfterBand(1)).toBe(true);
	});

	it('places into A2 after passing A1 and stopping on A2', () => {
		const out = evaluatePlacement([
			{ band: 'A1', correct: 2, total: 3, passed: true },
			{ band: 'A2', correct: 1, total: 3, passed: false }
		]);
		expect(out.placedLevel).toBe('A2');
		expect(out.bandScores.map((b) => b.passed)).toEqual([true, false]);
	});

	it('places into B1 after passing A1 and A2', () => {
		const out = evaluatePlacement([
			{ band: 'A1', correct: 3, total: 3, passed: true },
			{ band: 'A2', correct: 2, total: 3, passed: true },
			{ band: 'B1', correct: 0, total: 3, passed: false }
		]);
		expect(out.placedLevel).toBe('B1');
	});

	it('places into B2 after passing A1..B1 and into C1 after passing all 4 bands', () => {
		const b2 = evaluatePlacement([
			{ band: 'A1', correct: 3, total: 3, passed: true },
			{ band: 'A2', correct: 3, total: 3, passed: true },
			{ band: 'B1', correct: 2, total: 3, passed: true },
			{ band: 'B2', correct: 1, total: 3, passed: false }
		]);
		expect(b2.placedLevel).toBe('B2');
		expect(startingUnitIdForLevel(b2.placedLevel)).toBe('b2-unit-01');

		const c1 = evaluatePlacement([
			{ band: 'A1', correct: 3, total: 3, passed: true },
			{ band: 'A2', correct: 3, total: 3, passed: true },
			{ band: 'B1', correct: 3, total: 3, passed: true },
			{ band: 'B2', correct: 2, total: 3, passed: true }
		]);
		expect(c1.placedLevel).toBe('C1');
		expect(startingUnitIdForLevel(c1.placedLevel)).toBe('c1-unit-01');
		expect(shouldStopAfterBand(BAND_PASS_THRESHOLD)).toBe(false);
	});
});

describe('loadPlacementBand', () => {
	it('loads 3 objective non-audio exercises for every placement band A1..B2', async () => {
		for (const band of PLACEMENT_BANDS) {
			const items = await loadPlacementBand(band);
			expect(items).toHaveLength(QUESTIONS_PER_BAND);
			for (const item of items) {
				expect(item.band).toBe(band);
				expect(['dictation', 'listening', 'speak', 'productive']).not.toContain(item.exercise.type);
			}
		}
	});
});

describe('applyPlacementLevel', () => {
	beforeEach(async () => {
		await resetDatabase();
	});

	it('stores placedLevel and onboarded without creating fake progress or SRS cards, and clears on A1', async () => {
		const saved = await applyPlacementLevel('B1');
		expect(saved.placedLevel).toBe('B1');
		expect(saved.onboarded).toBe(true);
		expect(await progressRepo.getAllProgress()).toHaveLength(0);
		expect(await srsRepo.getAllCards()).toHaveLength(0);

		const cleared = await applyPlacementLevel('A1');
		expect(cleared.placedLevel).toBeUndefined();
		expect(cleared.onboarded).toBe(true);
		const reloaded = await settingsRepo.getSettings();
		expect(reloaded.placedLevel).toBeUndefined();
		expect(reloaded.onboarded).toBe(true);
	});
});
