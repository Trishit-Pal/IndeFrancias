import { describe, it, expect, beforeEach } from 'vitest';
import { assessmentsRepo, resetDatabase, statsRepo, streakRepo } from '../db';
import { todayKey } from '../utils/date';
import { completeMockExam } from './completeExam';
import { scoreExam } from './score';

describe('completeMockExam', () => {
	const NOW = new Date('2026-12-15T10:00:00');
	const DAY = todayKey(NOW);

	beforeEach(async () => {
		await resetDatabase();
	});

	it('does not advance streak or award XP on a failed mock exam, while recording attempt & minutes', async () => {
		const failed = scoreExam({ listening: 4, reading: 10, writing: 10, speaking: 10 });
		expect(failed.passed).toBe(false);

		const outcome = await completeMockExam({
			assessmentId: 'delf_mock:a2',
			assessmentSlug: 'delf-a2',
			result: failed,
			durationMs: 12 * 60_000,
			now: NOW
		});

		expect(outcome).toEqual({ awarded: false, xp: 0, improvedScore: false });
		const streak = await streakRepo.getStreak();
		expect(streak.currentStreak).toBe(0);

		const saved = await assessmentsRepo.getAssessment('delf_mock:a2');
		expect(saved?.xpAwarded).toBe(0);
		expect(saved?.score).toBe(34);
		expect(saved?.skillScores).toEqual({ listening: 4, reading: 10, writing: 10, speaking: 10 });

		const stats = await statsRepo.getStats(DAY);
		expect(stats.xp).toBe(0);
		expect(stats.minutes).toBe(12);
	});

	it('awards XP once on first pass, stores skillScores, and upgrades score on improved retake without re-awarding XP', async () => {
		const firstPass = scoreExam({ listening: 14, reading: 14, writing: 13, speaking: 13 });
		const first = await completeMockExam({
			assessmentId: 'delf_mock:b1',
			assessmentSlug: 'delf-b1',
			result: firstPass,
			durationMs: 20 * 60_000,
			now: NOW
		});

		expect(first.awarded).toBe(true);
		expect(first.xp).toBeGreaterThan(0);
		expect((await streakRepo.getStreak()).currentStreak).toBe(1);

		const improved = scoreExam({ listening: 22, reading: 21, writing: 20, speaking: 20 });
		const second = await completeMockExam({
			assessmentId: 'delf_mock:b1',
			assessmentSlug: 'delf-b1',
			result: improved,
			durationMs: 15 * 60_000,
			now: new Date(NOW.getTime() + 60_000)
		});

		expect(second).toEqual({ awarded: false, xp: 0, improvedScore: true });
		const saved = await assessmentsRepo.getAssessment('delf_mock:b1');
		expect(saved?.score).toBe(83);
		expect(saved?.xpAwarded).toBe(first.xp);
		expect(saved?.skillScores).toEqual({ listening: 22, reading: 21, writing: 20, speaking: 20 });

		const stats = await statsRepo.getStats(DAY);
		expect(stats.xp).toBe(first.xp);
		expect(stats.minutes).toBe(35);
	});

	it('never overwrites an existing pass when a later attempt fails', async () => {
		const passed = scoreExam({ listening: 18, reading: 18, writing: 18, speaking: 18 });
		await completeMockExam({
			assessmentId: 'delf_mock:b2',
			assessmentSlug: 'delf-b2',
			result: passed,
			now: NOW
		});

		const failed = scoreExam({ listening: 2, reading: 5, writing: 5, speaking: 5 });
		await completeMockExam({
			assessmentId: 'delf_mock:b2',
			assessmentSlug: 'delf-b2',
			result: failed,
			now: new Date(NOW.getTime() + 60_000)
		});

		const saved = await assessmentsRepo.getAssessment('delf_mock:b2');
		expect(saved?.score).toBe(72);
		expect(saved?.xpAwarded).toBeGreaterThan(0);
	});
});
