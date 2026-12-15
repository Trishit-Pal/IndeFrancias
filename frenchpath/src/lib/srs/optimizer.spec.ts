import { describe, it, expect, beforeEach } from 'vitest';
import { generatorParameters } from 'ts-fsrs';
import { resetDatabase, reviewLogRepo, settingsRepo } from '../db';
import {
	shouldRunOptimizer,
	maybeRunFsrsOptimizer,
	resetFsrsWeights,
	FSRS_OPTIMIZER_MIN_REVIEWS,
	FSRS_OPTIMIZER_INTERVAL_MS,
	type FsrsOptimizerResult
} from './optimizer';

describe('shouldRunOptimizer', () => {
	const NOW = 1_800_000_000_000;
	it('refuses below the review floor', () => {
		expect(shouldRunOptimizer(FSRS_OPTIMIZER_MIN_REVIEWS - 1, null, NOW)).toBe(false);
	});
	it('runs at the floor when never optimized', () => {
		expect(shouldRunOptimizer(FSRS_OPTIMIZER_MIN_REVIEWS, null, NOW)).toBe(true);
	});
	it('respects the weekly interval', () => {
		expect(shouldRunOptimizer(600, NOW - FSRS_OPTIMIZER_INTERVAL_MS + 1, NOW)).toBe(false);
		expect(shouldRunOptimizer(600, NOW - FSRS_OPTIMIZER_INTERVAL_MS - 1, NOW)).toBe(true);
	});
});

describe('maybeRunFsrsOptimizer race & single-flight guards', () => {
	beforeEach(async () => {
		await resetDatabase();
		const now = Date.now();
		for (let i = 0; i < FSRS_OPTIMIZER_MIN_REVIEWS; i++) {
			await reviewLogRepo.appendReviewLog({
				cardId: `u1:c${i % 20}`,
				ts: now - i * 1000,
				grade: 3,
				state: 2,
				stability: 5,
				difficulty: 5,
				elapsedDays: 1,
				scheduledDays: 4
			});
		}
	});

	it('discards stale worker weights when resetFsrsWeights runs while training is in flight', async () => {
		let finishTrainer!: (res: FsrsOptimizerResult) => void;
		const trainerPromise = new Promise<FsrsOptimizerResult>((resolve) => {
			finishTrainer = resolve;
		});

		const run = maybeRunFsrsOptimizer(undefined, () => trainerPromise);
		// Let settings/reviewCount reads settle and trainer start.
		await new Promise((r) => setTimeout(r, 25));

		await resetFsrsWeights();
		finishTrainer({
			weights: [...generatorParameters().w],
			reviewCount: FSRS_OPTIMIZER_MIN_REVIEWS,
			optimizedAt: Date.now()
		});
		await run;

		const settings = await settingsRepo.getSettings();
		expect(settings.fsrsWeights).toBeNull();
		expect(settings.fsrsOptimizedAt).toBeNull();
		expect(settings.fsrsOptimizedReviewCount).toBe(0);
	});

	it('deduplicates concurrent maybeRunFsrsOptimizer calls inside the same tab', async () => {
		let calls = 0;
		const trainer = async (): Promise<FsrsOptimizerResult> => {
			calls += 1;
			await new Promise((r) => setTimeout(r, 20));
			return {
				weights: [...generatorParameters().w],
				reviewCount: FSRS_OPTIMIZER_MIN_REVIEWS,
				optimizedAt: Date.now()
			};
		};

		await Promise.all([
			maybeRunFsrsOptimizer(undefined, trainer),
			maybeRunFsrsOptimizer(undefined, trainer)
		]);

		expect(calls).toBe(1);
		expect((await settingsRepo.getSettings()).fsrsWeights).not.toBeNull();
	});
});
