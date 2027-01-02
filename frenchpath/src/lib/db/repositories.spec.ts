import { describe, it, expect, beforeEach } from 'vitest';
import { resetDatabase } from './db';
import * as streakRepo from './repositories/streak';
import * as skillProfileRepo from './repositories/skillProfile';
import * as progressRepo from './repositories/progress';
import * as settingsRepo from './repositories/settings';
import * as srsRepo from './repositories/srs';
import * as reviewLogRepo from './repositories/reviewLog';
import * as statsRepo from './repositories/stats';
import * as assessmentsRepo from './repositories/assessments';
import * as mistakesRepo from './repositories/mistakes';
import * as practiceProgressRepo from './repositories/practiceProgress';
import { createSrsCard } from '../srs/fsrs';

beforeEach(async () => {
	await resetDatabase();
});

describe('streak repository', () => {
	it('returns an initial streak, then persists updates', async () => {
		const initial = await streakRepo.getStreak();
		expect(initial.currentStreak).toBe(0);
		expect(initial.freezesAvailable).toBe(3);

		await streakRepo.putStreak({
			...initial,
			currentStreak: 5,
			longestStreak: 5,
			lastActiveDate: '2026-01-01'
		});
		expect((await streakRepo.getStreak()).currentStreak).toBe(5);
	});
});

describe('skillProfile repository', () => {
	it('stores, reads, and lists skill profiles', async () => {
		await skillProfileRepo.putSkillProfile({
			skill: 'reading',
			estimatedLevel: 'A1',
			updatedAt: 1
		});
		expect((await skillProfileRepo.getSkillProfile('reading'))?.estimatedLevel).toBe('A1');
		expect(await skillProfileRepo.getAllSkillProfiles()).toHaveLength(1);
	});
});

describe('progress repository', () => {
	it('lists all progress records', async () => {
		await progressRepo.putProgress({
			lessonId: 'a',
			status: 'completed',
			score: 80,
			attempts: 1,
			lastVisited: 1,
			cefrLevel: 'A1'
		});
		await progressRepo.putProgress({
			lessonId: 'b',
			status: 'available',
			score: 0,
			attempts: 0,
			lastVisited: 2,
			cefrLevel: 'A1'
		});
		expect(await progressRepo.getAllProgress()).toHaveLength(2);
		expect((await progressRepo.getProgress('a'))?.score).toBe(80);
		await progressRepo.putProgress({
			lessonId: 'a',
			status: 'completed',
			score: 95,
			attempts: 2,
			lastVisited: 3,
			cefrLevel: 'A1'
		});
		expect((await progressRepo.getProgress('a'))?.score).toBe(95);
	});
});

describe('settings repository', () => {
	it('returns defaults and merges partial updates cleanly', async () => {
		const initial = await settingsRepo.getSettings();
		expect(initial.uiLanguage).toBe('en');
		await settingsRepo.saveSettings({ dailyGoalXp: 75, theme: 'dark' });
		const updated = await settingsRepo.getSettings();
		expect(updated.dailyGoalXp).toBe(75);
		expect(updated.theme).toBe('dark');
		expect(updated.uiLanguage).toBe('en');
	});

	it('merges concurrent updateSettings calls atomically without losing array entries', async () => {
		await Promise.all([
			settingsRepo.updateSettings((cur) => ({
				celebratedMilestones: [...(cur.celebratedMilestones ?? []), 7]
			})),
			settingsRepo.updateSettings((cur) => ({
				celebratedMilestones: [...(cur.celebratedMilestones ?? []), 30]
			}))
		]);
		const saved = await settingsRepo.getSettings();
		expect(saved.celebratedMilestones).toEqual(expect.arrayContaining([7, 30]));
		expect(saved.celebratedMilestones).toHaveLength(2);
	});
});

describe('srs repository', () => {
	it('supports put, batch put, existence checks, counts, due queries, and strict next-due bounds', async () => {
		const now = new Date('2026-06-01T12:00:00.000Z');
		const past = new Date(now.getTime() - 60_000);
		const exact = new Date(now.getTime());
		const future1 = new Date(now.getTime() + 60_000);
		const future2 = new Date(now.getTime() + 120_000);

		const mk = (cardId: string, due: Date) => ({
			...createSrsCard({ cardId, contentId: cardId, cefrLevel: 'A1', skill: 'reading' }),
			due
		});

		await srsRepo.putCards([
			mk('u1:past', past),
			mk('u1:exact', exact),
			mk('u1:future2', future2),
			mk('u1:future1', future1)
		]);

		expect(await srsRepo.hasCard('u1:past')).toBe(true);
		expect(await srsRepo.hasCard('u1:missing')).toBe(false);
		expect(await srsRepo.countCards()).toBe(4);
		expect(await srsRepo.countDue(now)).toBe(2);

		const due = await srsRepo.getDueCards(now);
		expect(due.map((c) => c.cardId)).toEqual(['u1:past', 'u1:exact']);
		expect((await srsRepo.getDueCards(now, 1)).map((c) => c.cardId)).toEqual(['u1:past']);

		// Strict lower bound excludes `exact` and picks `future1` before `future2`.
		expect((await srsRepo.getNextDueAfter(now))?.cardId).toBe('u1:future1');
	});
});

describe('reviewLog repository', () => {
	it('appends logs and queries by cardId and timestamp lower bound', async () => {
		const row = (cardId: string, ts: number) => ({
			cardId,
			ts,
			grade: 3,
			state: 2,
			stability: 1,
			difficulty: 5,
			elapsedDays: 0,
			scheduledDays: 1
		});
		const id1 = await reviewLogRepo.appendReviewLog(row('u1:a', 1000));
		const id2 = await reviewLogRepo.appendReviewLog(row('u1:b', 2000));
		await reviewLogRepo.appendReviewLog(row('u1:a', 3000));

		expect(id2).toBeGreaterThan(id1);
		expect(await reviewLogRepo.countReviews()).toBe(3);
		expect((await reviewLogRepo.getLogsForCard('u1:a')).map((r) => r.ts)).toEqual([1000, 3000]);
		expect((await reviewLogRepo.getLogsSince(2000)).map((r) => r.ts)).toEqual([2000, 3000]);
	});
});

describe('stats repository', () => {
	it('accumulates deltas atomically across calls and lists all days', async () => {
		expect((await statsRepo.getStats('2026-06-01')).xp).toBe(0);
		await statsRepo.addStats('2026-06-01', { xp: 20, lessonsCompleted: 1 });
		await statsRepo.addStats('2026-06-01', { xp: 15, reviewsDone: 5, minutes: 3 });
		await statsRepo.addStats('2026-06-02', { xp: 10 });

		const day1 = await statsRepo.getStats('2026-06-01');
		expect(day1).toEqual({
			date: '2026-06-01',
			xp: 35,
			minutes: 3,
			lessonsCompleted: 1,
			reviewsDone: 5
		});
		expect(await statsRepo.getAllStats()).toHaveLength(2);
	});
});

describe('assessments repository & cooldowns', () => {
	it('enforces 24h cooldown on failed assessments, clears on expiry or pass, and wipes on reset', async () => {
		const now = Date.now();
		await assessmentsRepo.saveAssessment({
			assessmentId: 'checkpoint:g1',
			kind: 'unit_checkpoint',
			refId: 'g1',
			score: 40,
			xpAwarded: 0,
			completedAt: now,
			lastFailedAt: now - 60_000
		});
		const activeMs = await assessmentsRepo.getCheckpointCooldownMs('checkpoint:g1');
		expect(activeMs).not.toBeNull();
		expect(activeMs!).toBeGreaterThan(0);

		// Expired (>24h ago) lifts cooldown.
		await assessmentsRepo.saveAssessment({
			assessmentId: 'checkpoint:g1',
			kind: 'unit_checkpoint',
			refId: 'g1',
			score: 40,
			xpAwarded: 0,
			completedAt: now,
			lastFailedAt: now - 25 * 60 * 60 * 1000
		});
		expect(await assessmentsRepo.getCheckpointCooldownMs('checkpoint:g1')).toBeNull();

		// Passing lifts cooldown even if a previous lastFailedAt is still present.
		await assessmentsRepo.saveAssessment({
			assessmentId: 'checkpoint:g1',
			kind: 'unit_checkpoint',
			refId: 'g1',
			score: 90,
			xpAwarded: 60,
			completedAt: now,
			lastFailedAt: now - 60_000
		});
		expect(await assessmentsRepo.getCheckpointCooldownMs('checkpoint:g1')).toBeNull();
		expect(await assessmentsRepo.listAssessments()).toHaveLength(1);

		await resetDatabase();
		expect(await assessmentsRepo.listAssessments()).toEqual([]);
	});
});

describe('mistakes repository', () => {
	it('stores, filters active vs resolved mistakes by recency and CEFR level, and deletes entries', async () => {
		await mistakesRepo.putMistake({
			id: 'a1-unit-01::ex-1',
			source: 'lesson',
			unitId: 'a1-unit-01',
			exerciseId: 'ex-1',
			exerciseType: 'cloze',
			cefrLevel: 'A1',
			lastWrongAnswer: 'suis',
			rubricRuleIds: ['avoir-age'],
			missCount: 2,
			lastMissedAt: 1000,
			resolvedAt: null
		});
		await mistakesRepo.putMistake({
			id: 'a2-unit-01::ex-2',
			source: 'checkpoint',
			unitId: 'a2-unit-01',
			exerciseId: 'ex-2',
			exerciseType: 'conjugation',
			cefrLevel: 'A2',
			lastWrongAnswer: 'vas',
			rubricRuleIds: [],
			missCount: 1,
			lastMissedAt: 2000,
			resolvedAt: null
		});
		await mistakesRepo.putMistake({
			id: 'a1-unit-02::ex-3',
			source: 'lesson',
			unitId: 'a1-unit-02',
			exerciseId: 'ex-3',
			exerciseType: 'mcq',
			cefrLevel: 'A1',
			lastWrongAnswer: 'la',
			rubricRuleIds: [],
			missCount: 1,
			lastMissedAt: 3000,
			resolvedAt: 4000
		});

		expect((await mistakesRepo.getMistake('a1-unit-01::ex-1'))?.missCount).toBe(2);
		expect(await mistakesRepo.countActiveMistakes()).toBe(2);
		expect((await mistakesRepo.getActiveMistakes()).map((r) => r.id)).toEqual([
			'a2-unit-01::ex-2',
			'a1-unit-01::ex-1'
		]);
		expect(await mistakesRepo.getMistakesByLevel('A1')).toHaveLength(2);

		await mistakesRepo.deleteMistake('a2-unit-01::ex-2');
		expect(await mistakesRepo.countActiveMistakes()).toBe(1);
		expect(await mistakesRepo.getAllMistakes()).toHaveLength(2);
	});
});

describe('practiceProgress repository', () => {
	it('persists and queries verb-tense mastery and dialogue records by kind and CEFR level', async () => {
		await practiceProgressRepo.putPracticeProgress({
			id: 'verb:etre:present',
			kind: 'verb_tense',
			refId: 'etre:present',
			cefrLevel: 'A1',
			bestScore: 88,
			attempts: 2,
			correctStreak: 2,
			updatedAt: 5000,
			lastXpDate: '2026-12-21'
		});
		await practiceProgressRepo.putPracticeProgress({
			id: 'dialogue:a2-gare',
			kind: 'dialogue',
			refId: 'a2-gare',
			cefrLevel: 'A2',
			bestScore: 100,
			attempts: 1,
			correctStreak: 1,
			updatedAt: 6000
		});

		expect((await practiceProgressRepo.getPracticeProgress('verb:etre:present'))?.bestScore).toBe(
			88
		);
		expect(await practiceProgressRepo.getPracticeProgressByKind('verb_tense')).toHaveLength(1);
		expect(await practiceProgressRepo.getPracticeProgressByKind('dialogue')).toHaveLength(1);
		expect(await practiceProgressRepo.getPracticeProgressByLevel('A2')).toHaveLength(1);
		expect(await practiceProgressRepo.getAllPracticeProgress()).toHaveLength(2);
	});
});
