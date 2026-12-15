import { describe, it, expect } from 'vitest';
import type { UnitSummary } from '../content/schema';
import type { AssessmentRecord, ProgressRecord, ReviewLogRecord, SrsCard } from '../db/schema';
import {
	buildCefrMastery,
	buildMemoryMaturity,
	buildRecallSummary,
	buildReviewForecast,
	MATURE_STABILITY_DAYS
} from './learningAnalytics';

function makeCard(overrides: Partial<SrsCard>): SrsCard {
	return {
		cardId: 'a1-unit-01:c1',
		contentId: 'c1',
		cefrLevel: 'A1',
		skill: 'reading',
		due: new Date('2026-12-15T09:00:00'),
		stability: 0,
		difficulty: 0,
		elapsed_days: 0,
		scheduled_days: 0,
		learning_steps: 0,
		reps: 0,
		lapses: 0,
		state: 0,
		schedulerVersion: '5',
		...overrides
	};
}

describe('buildReviewForecast', () => {
	const NOW = new Date('2026-12-15T10:00:00');

	it('groups overdue and due-today cards into index 0 and future cards into matching local days', () => {
		const cards: SrsCard[] = [
			makeCard({ cardId: 'overdue', due: new Date('2026-12-10T08:00:00') }),
			makeCard({ cardId: 'today', due: new Date('2026-12-15T22:00:00') }),
			makeCard({ cardId: 'tomorrow', due: new Date('2026-12-16T06:00:00') }),
			makeCard({ cardId: 'day6', due: new Date('2026-12-21T12:00:00') }),
			makeCard({ cardId: 'beyond', due: new Date('2026-12-22T01:00:00') })
		];

		const forecast = buildReviewForecast(cards, NOW, 7);
		expect(forecast).toHaveLength(7);
		expect(forecast[0]).toEqual({ date: '2026-12-15', label: '12-15', count: 2, isToday: true });
		expect(forecast[1]).toEqual({ date: '2026-12-16', label: '12-16', count: 1, isToday: false });
		expect(forecast[6]).toEqual({ date: '2026-12-21', label: '12-21', count: 1, isToday: false });
		expect(forecast.reduce((sum, d) => sum + d.count, 0)).toBe(4);
	});
});

describe('buildMemoryMaturity', () => {
	it('buckets cards into new, learning, young, mature, and leech counts', () => {
		const cards: SrsCard[] = [
			makeCard({ cardId: 'new', state: 0, reps: 0 }),
			makeCard({ cardId: 'learning', state: 1, reps: 1, stability: 0.5 }),
			makeCard({ cardId: 'relearning-leech', state: 3, reps: 6, lapses: 4, stability: 1 }),
			makeCard({ cardId: 'young', state: 2, reps: 3, stability: MATURE_STABILITY_DAYS - 1 }),
			makeCard({ cardId: 'mature', state: 2, reps: 8, stability: MATURE_STABILITY_DAYS })
		];

		expect(buildMemoryMaturity(cards)).toEqual({
			total: 5,
			newCount: 1,
			learningCount: 2,
			youngCount: 1,
			matureCount: 1,
			leechCount: 1
		});
	});
});

describe('buildRecallSummary', () => {
	it('returns null rates when no logs exist', () => {
		expect(buildRecallSummary([], 0.9)).toEqual({
			totalReviews: 0,
			recallRate: null,
			targetPercent: 90,
			medianSeconds: null
		});
	});

	it('computes recall accuracy and capped median response time in seconds', () => {
		const logs: ReviewLogRecord[] = [
			{
				cardId: 'c1',
				ts: 1,
				grade: 3,
				state: 2,
				stability: 5,
				difficulty: 5,
				elapsedDays: 1,
				scheduledDays: 4,
				reviewDurationMs: 3000
			},
			{
				cardId: 'c2',
				ts: 2,
				grade: 1,
				state: 2,
				stability: 2,
				difficulty: 6,
				elapsedDays: 1,
				scheduledDays: 1,
				reviewDurationMs: 600_000
			},
			{
				cardId: 'c3',
				ts: 3,
				grade: 4,
				state: 2,
				stability: 12,
				difficulty: 4,
				elapsedDays: 3,
				scheduledDays: 12,
				reviewDurationMs: 5000
			},
			{
				cardId: 'c4',
				ts: 4,
				grade: 2,
				state: 2,
				stability: 6,
				difficulty: 5,
				elapsedDays: 2,
				scheduledDays: 6,
				reviewDurationMs: 7000
			}
		];

		expect(buildRecallSummary(logs, 0.9)).toEqual({
			totalReviews: 4,
			recallRate: 75,
			targetPercent: 90,
			medianSeconds: 6
		});
	});
});

describe('buildCefrMastery', () => {
	it('computes per-CEFR unit completion and milestone pass status', () => {
		const units: UnitSummary[] = [
			{ id: 'a1-1', cefrLevel: 'A1', order: 1, title: 'U1', objective: 'O1' },
			{ id: 'a1-2', cefrLevel: 'A1', order: 2, title: 'U2', objective: 'O2' },
			{ id: 'a2-1', cefrLevel: 'A2', order: 1, title: 'U3', objective: 'O3' }
		];
		const progress: ProgressRecord[] = [
			{
				lessonId: 'a1-1',
				status: 'completed',
				score: 90,
				attempts: 1,
				lastVisited: 1,
				cefrLevel: 'A1'
			},
			{
				lessonId: 'a1-2',
				status: 'completed',
				score: 85,
				attempts: 1,
				lastVisited: 2,
				cefrLevel: 'A1'
			}
		];
		const assessments: AssessmentRecord[] = [
			{
				assessmentId: 'gate:mA1',
				kind: 'cefr_milestone',
				refId: 'mA1',
				score: 88,
				xpAwarded: 100,
				completedAt: 3
			}
		];

		expect(buildCefrMastery(units, progress, assessments)).toEqual([
			{ level: 'A1', completed: 2, total: 2, pct: 100, milestonePassed: true },
			{ level: 'A2', completed: 0, total: 1, pct: 0, milestonePassed: false }
		]);
	});
});
