import { describe, it, expect, beforeEach } from 'vitest';
import {
	assessmentsRepo,
	progressRepo,
	resetDatabase,
	settingsRepo,
	srsRepo,
	statsRepo
} from '../db';
import { createSrsCard } from '../srs/fsrs';
import { todayKey } from '../utils/date';
import { loadHomeSnapshot } from './homeSnapshot';

describe('loadHomeSnapshot', () => {
	const NOW = new Date('2026-12-15T10:00:00');
	const TODAY = todayKey(NOW);

	beforeEach(async () => {
		await resetDatabase();
	});

	it('loads consistent due count, next-due wait, daily goal, total XP, and passed gates in one snapshot', async () => {
		await settingsRepo.saveSettings({ dailyGoalXp: 50, onboarded: true });
		await statsRepo.addStats(TODAY, { xp: 60, lessonsCompleted: 1 });
		await progressRepo.putProgress({
			lessonId: 'a1-unit-01',
			status: 'completed',
			score: 100,
			bestCorrect: 6,
			attempts: 1,
			lastVisited: NOW.getTime(),
			cefrLevel: 'A1'
		});
		await assessmentsRepo.saveAssessment({
			assessmentId: 'gate:g1',
			kind: 'unit_checkpoint',
			refId: 'g1',
			score: 90,
			xpAwarded: 50,
			completedAt: NOW.getTime()
		});
		const dueCard = createSrsCard({
			cardId: 'a1-unit-01:c1',
			contentId: 'c1',
			cefrLevel: 'A1',
			skill: 'reading',
			now: new Date(NOW.getTime() - 10_000)
		});
		const futureCard = createSrsCard({
			cardId: 'a1-unit-01:c2',
			contentId: 'c2',
			cefrLevel: 'A1',
			skill: 'reading',
			now: new Date(NOW.getTime() + 3 * 3_600_000)
		});
		await srsRepo.putCards([dueCard, futureCard]);

		const snap = await loadHomeSnapshot(NOW);
		expect(snap.dueCount).toBe(1);
		expect(snap.cardCount).toBe(2);
		expect(snap.nextDue).toBe('3h');
		expect(snap.goal).toEqual({ xp: 60, goal: 50, met: true });
		expect(snap.totalXp).toBe(60);
		expect(snap.passedIds.has('gate:g1')).toBe(true);
	});
});
