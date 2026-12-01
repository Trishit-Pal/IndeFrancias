import { describe, it, expect } from 'vitest';
import { generatorParameters } from 'ts-fsrs';
import {
	shouldRunOptimizer,
	FSRS_OPTIMIZER_MIN_REVIEWS,
	FSRS_OPTIMIZER_INTERVAL_MS,
	assertUsableOptimizerWeights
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

describe('assertUsableOptimizerWeights', () => {
	const expected = generatorParameters().w.length;
	const usable = () => Array.from({ length: expected }, () => 0.5);

	it('accepts a finite vector of the scheduler length, including 0 and -0', () => {
		const weights = usable();
		weights[0] = 0;
		weights[1] = -0;
		expect(() => assertUsableOptimizerWeights(weights, expected)).not.toThrow();
	});

	it('rejects a non-finite weight', () => {
		for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
			const weights = usable();
			weights[3] = bad;
			expect(() => assertUsableOptimizerWeights(weights, expected)).toThrow(
				/non-finite weight/
			);
		}
	});

	it('rejects the wrong length before it looks at finiteness', () => {
		expect(() => assertUsableOptimizerWeights([Number.NaN], expected)).toThrow(
			/returned 1 weights, expected/
		);
	});
});
