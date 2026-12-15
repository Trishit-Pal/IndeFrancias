import { describe, it, expect, beforeEach } from 'vitest';
import type { UnitSummary } from '../content/schema';
import {
	assessmentsRepo,
	progressRepo,
	resetDatabase,
	reviewLogRepo,
	settingsRepo,
	statsRepo
} from '../db';
import { todayKey } from '../utils/date';
import { loadProgressSnapshot } from './progressSnapshot';

const UNITS: UnitSummary[] = [
	{ id: 'a1-unit-01', cefrLevel: 'A1', order: 1, title: 'U1', objective: 'Obj 1' },
	{ id: 'a1-unit-02', cefrLevel: 'A1', order: 2, title: 'U2', objective: 'Obj 2' }
];

describe('loadProgressSnapshot', () => {
	const NOW = new Date('2026-12-15T10:00:00');
	const TODAY = todayKey(NOW);

	beforeEach(async () => {
		await resetDatabase();
	});

	it('filters completedUnits to active unitSummaries and bounds reviewLog to the recent 30-day window', async () => {
		await settingsRepo.saveSettings({ dailyGoalXp: 30 });
		await statsRepo.addStats(TODAY, { xp: 40, minutes: 8.5, lessonsCompleted: 1 });
		await progressRepo.putProgress({
			lessonId: 'a1-unit-01',
			status: 'completed',
			score: 90,
			attempts: 1,
			lastVisited: NOW.getTime(),
			cefrLevel: 'A1'
		});
		// Legacy / retired unit id that no longer exists in unitSummaries
		await progressRepo.putProgress({
			lessonId: 'retired-unit-99',
			status: 'completed',
			score: 100,
			attempts: 1,
			lastVisited: NOW.getTime(),
			cefrLevel: 'A1'
		});
		await assessmentsRepo.saveAssessment({
			assessmentId: 'delf_mock:a2',
			kind: 'delf_mock',
			refId: 'delf-a2',
			score: 76,
			xpAwarded: 100,
			completedAt: NOW.getTime(),
			skillScores: { listening: 20, reading: 19, writing: 18, speaking: 19 }
		});
		// One recent log + one 90-day-old log that should be excluded from the 30-day window
		await reviewLogRepo.appendReviewLog({
			cardId: 'a1-unit-01:c1',
			ts: NOW.getTime() - 3_600_000,
			grade: 3,
			state: 2,
			stability: 10,
			difficulty: 5,
			elapsedDays: 2,
			scheduledDays: 10,
			reviewDurationMs: 4200
		});
		await reviewLogRepo.appendReviewLog({
			cardId: 'a1-unit-01:c1',
			ts: NOW.getTime() - 90 * 86_400_000,
			grade: 1,
			state: 2,
			stability: 2,
			difficulty: 6,
			elapsedDays: 1,
			scheduledDays: 2
		});

		const snap = await loadProgressSnapshot(UNITS, NOW);
		expect(snap.completedUnits).toBe(1);
		expect(snap.recentLogs30d).toHaveLength(1);
		expect(snap.weekLogs).toHaveLength(1);
		expect(snap.todayStat.minutes).toBe(8.5);
		expect(snap.goal).toEqual({ xp: 40, goal: 30, met: true });
		expect(snap.assessments[0]?.skillScores?.listening).toBe(20);
	});
});
