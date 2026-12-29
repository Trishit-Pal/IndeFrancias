// src/lib/pwa/merge.spec.ts
import { describe, it, expect } from 'vitest';
import { mergePayloads } from './merge';
import type { BackupPayload } from './backupSchema';
import { lastNDayKeys, todayKey } from '../utils/date';

const payload = (over: Partial<BackupPayload> = {}): BackupPayload => ({
	settings: null,
	progress: [],
	srsCards: [],
	reviewLog: [],
	streak: [],
	stats: [],
	skillProfile: [],
	assessments: [],
	mistakes: [],
	practiceProgress: [],
	...over
});

const prog = (lessonId: string, lastVisited: number, score = 80) => ({
	lessonId,
	status: 'completed' as const,
	score,
	attempts: 1,
	lastVisited,
	cefrLevel: 'A1' as const
});

const card = (cardId: string, last_review?: string, reps = 0) => ({
	cardId,
	contentId: 'content-1',
	cefrLevel: 'A1' as const,
	skill: 'reading' as const,
	due: '2026-01-01T00:00:00.000Z',
	stability: 1,
	difficulty: 1,
	elapsed_days: 0,
	scheduled_days: 0,
	learning_steps: 0,
	reps,
	lapses: 0,
	state: 2,
	last_review,
	schedulerVersion: '6'
});

const review = (id: number | undefined, cardId: string, ts: number, grade: number) => ({
	id,
	cardId,
	ts,
	grade,
	state: 2,
	stability: 1,
	difficulty: 1,
	elapsedDays: 0,
	scheduledDays: 0
});

const streakRec = (
	currentStreak: number,
	longestStreak: number,
	lastActiveDate: string,
	freezesAvailable = 0,
	freezesUsed = 0
) => ({
	id: 'streak' as const,
	currentStreak,
	longestStreak,
	lastActiveDate,
	freezesAvailable,
	freezesUsed
});

const stat = (
	date: string,
	xp: number,
	minutes: number,
	lessonsCompleted: number,
	reviewsDone: number
) => ({ date, xp, minutes, lessonsCompleted, reviewsDone });

const skillRec = (
	skill: 'listening' | 'reading' | 'spokenInteraction' | 'spokenProduction' | 'writing',
	estimatedLevel: 'A1' | 'A2' | 'B1' | 'B2' | 'C1',
	updatedAt: number
) => ({ skill, estimatedLevel, updatedAt });

const assessment = (
	assessmentId: string,
	completedAt: number,
	score = 90,
	extra: { xpAwarded?: number; lastFailedAt?: number } = {}
) => ({
	assessmentId,
	kind: 'unit_checkpoint' as const,
	refId: 'u1',
	score,
	xpAwarded: 10,
	completedAt,
	...extra
});

const settings = (over: Partial<NonNullable<BackupPayload['settings']>> = {}) => ({
	uiLanguage: 'en' as const,
	targetRetention: 0.9,
	dailyGoalXp: 50,
	ttsVoice: null,
	audioSpeed: 1,
	theme: 'light' as const,
	reduceMotion: false,
	persistGranted: false,
	onboarded: true,
	celebratedMilestones: [] as number[],
	...over
});

describe('mergePayloads', () => {
	it('newer remote progress wins per lesson; summary counts it', () => {
		const local = payload({ progress: [prog('u1', 100, 60)] });
		const remote = payload({ progress: [prog('u1', 200, 90), prog('u2', 50)] });
		const { merged, summary } = mergePayloads(local, remote);
		expect(merged.progress).toHaveLength(2);
		expect(merged.progress.find((p) => p.lessonId === 'u1')?.lastVisited).toBe(200);
		expect(merged.progress.find((p) => p.lessonId === 'u1')?.score).toBe(90);
		expect(summary.newProgress).toBe(1); // only u2 is new-to-local
		expect(local.progress[0].score).toBe(60); // inputs untouched
	});

	it('srsCards: local card with later last_review is kept over an older remote one', () => {
		const local = payload({ srsCards: [card('c1', '2026-02-01T00:00:00.000Z', 3)] });
		const remote = payload({ srsCards: [card('c1', '2026-01-01T00:00:00.000Z', 9)] });
		const { merged, summary } = mergePayloads(local, remote);
		expect(merged.srsCards).toHaveLength(1);
		expect(merged.srsCards[0].last_review).toBe('2026-02-01T00:00:00.000Z');
		expect(merged.srsCards[0].reps).toBe(3);
		expect(summary.newCards).toBe(0);
	});

	it('srsCards: equal last_review ties break on higher reps; missing last_review counts as epoch 0', () => {
		const local = payload({ srsCards: [card('c1', undefined, 5)] });
		const remote = payload({ srsCards: [card('c1', undefined, 12)] });
		const { merged } = mergePayloads(local, remote);
		expect(merged.srsCards[0].reps).toBe(12);

		const local2 = payload({ srsCards: [card('c2', undefined, 1)] });
		const remote2 = payload({ srsCards: [card('c2', '2026-01-01T00:00:00.000Z', 0)] });
		const { merged: merged2 } = mergePayloads(local2, remote2);
		expect(merged2.srsCards[0].last_review).toBe('2026-01-01T00:00:00.000Z');
	});

	it('reviewLog: unions and dedups identical (cardId,ts,grade) triples; strips id', () => {
		const local = payload({ reviewLog: [review(1, 'c1', 1000, 3), review(2, 'c1', 2000, 4)] });
		const remote = payload({
			reviewLog: [review(9, 'c1', 1000, 3), review(10, 'c1', 3000, 2)]
		});
		const { merged, summary } = mergePayloads(local, remote);
		expect(merged.reviewLog).toHaveLength(3);
		expect(summary.newReviews).toBe(1); // only ts=3000 is new
		for (const r of merged.reviewLog) {
			expect(r).not.toHaveProperty('id');
		}
		expect(local.reviewLog[0].id).toBe(1); // inputs untouched
	});

	describe('streak: joined across devices', () => {
		const D = '2026-07-10';
		// `n` consecutive active stats days ending on `end`
		const activeDaysEndingOn = (end: string, n: number) =>
			lastNDayKeys(n, new Date(`${end}T00:00:00`)).map((d) => stat(d, 10, 5, 1, 1));

		it('later lastActiveDate sets the date and freezes; own streak survives when stats are silent', () => {
			const local = payload({ streak: [streakRec(3, 7, '2026-07-01', 1, 0)] });
			const remote = payload({ streak: [streakRec(10, 12, '2026-07-05', 0, 2)] });
			const { merged } = mergePayloads(local, remote);
			expect(merged.streak).toEqual([streakRec(10, 12, '2026-07-05', 0, 2)]);
		});

		it('adds the old phone run to the new phone day and agrees in both directions', () => {
			const a = payload({
				streak: [streakRec(30, 30, '2026-07-09')],
				stats: activeDaysEndingOn('2026-07-09', 30)
			});
			const b = payload({
				streak: [streakRec(1, 5, D)],
				stats: activeDaysEndingOn(D, 1)
			});
			const { merged } = mergePayloads(a, b);
			expect(merged.streak).toEqual([streakRec(31, 31, D)]);
			expect(mergePayloads(b, a).merged.streak).toEqual(merged.streak);
		});

		it('does not revive a stale streak across a gap', () => {
			const a = payload({
				streak: [streakRec(30, 30, '2026-07-05')],
				stats: activeDaysEndingOn('2026-07-05', 30)
			});
			const b = payload({
				streak: [streakRec(2, 2, D)],
				stats: activeDaysEndingOn(D, 2)
			});
			const { merged } = mergePayloads(a, b);
			expect(merged.streak[0].currentStreak).toBe(2);
			expect(merged.streak[0].longestStreak).toBe(30);
		});

		it('keeps a freeze-bridged streak that the stats alone cannot rebuild', () => {
			// both sides have a streak record so the join runs; merged stats have a gap at 2026-07-09
			const a = payload({
				streak: [streakRec(3, 3, '2026-07-09')],
				stats: [stat('2026-07-08', 10, 5, 1, 1)]
			});
			const b = payload({
				streak: [streakRec(10, 10, D, 0, 1)],
				stats: [stat(D, 10, 5, 1, 1)]
			});
			const { merged } = mergePayloads(a, b);
			expect(merged.streak[0].currentStreak).toBe(10);
			expect(mergePayloads(b, a).merged.streak[0].currentStreak).toBe(10);
		});

		it('the merged lastActiveDate counts as active even with a minutes-only stats row', () => {
			const a = payload({
				streak: [streakRec(4, 4, '2026-07-09')],
				stats: activeDaysEndingOn('2026-07-09', 4)
			});
			const b = payload({
				streak: [streakRec(1, 1, D)],
				stats: [stat(D, 0, 20, 0, 0)]
			});
			const { merged } = mergePayloads(a, b);
			expect(merged.streak).toEqual([streakRec(5, 5, D)]);
			expect(mergePayloads(b, a).merged.streak).toEqual(merged.streak);
		});

		it('the older snapshot joins when its last day is adjacent, even with a minutes-only stats row', () => {
			const a = payload({
				streak: [streakRec(4, 4, '2026-07-09')],
				stats: [...activeDaysEndingOn('2026-07-08', 3), stat('2026-07-09', 0, 20, 0, 0)]
			});
			const b = payload({
				streak: [streakRec(1, 1, D)],
				stats: activeDaysEndingOn(D, 1)
			});
			const { merged } = mergePayloads(a, b);
			expect(merged.streak[0].currentStreak).toBe(a.streak[0].currentStreak + 1);
			expect(merged.streak[0].longestStreak).toBe(5);
			expect(mergePayloads(b, a).merged.streak).toEqual(merged.streak);
		});

		it('a minutes-only or replay-only day that is no snapshot date does not bridge two runs', () => {
			const a = payload({
				streak: [streakRec(4, 4, '2026-07-07')],
				stats: activeDaysEndingOn('2026-07-07', 4)
			});
			const b = payload({
				streak: [streakRec(1, 1, D)],
				stats: [
					stat('2026-07-08', 0, 20, 0, 0),
					stat('2026-07-09', 0, 5, 1, 0),
					stat(D, 10, 5, 1, 0)
				]
			});
			const { merged } = mergePayloads(a, b);
			expect(merged.streak[0].currentStreak).toBe(1);
			expect(merged.streak[0].longestStreak).toBe(4);
			expect(mergePayloads(b, a).merged.streak).toEqual(merged.streak);
		});

		it('a freeze hole inside the older run keeps its count when it joins the newer day', () => {
			const holeDay = '2026-06-30'; // D-10
			const a = payload({
				streak: [streakRec(30, 30, '2026-07-09', 0, 1)],
				stats: activeDaysEndingOn('2026-07-09', 30).filter((s) => s.date !== holeDay)
			});
			const b = payload({
				streak: [streakRec(1, 1, D)],
				stats: activeDaysEndingOn(D, 1)
			});
			const { merged } = mergePayloads(a, b);
			expect(merged.streak[0].currentStreak).toBe(31);
			expect(merged.streak[0].longestStreak).toBe(31);
			expect(mergePayloads(b, a).merged.streak).toEqual(merged.streak);
		});

		it('an older last day with no qualifying stats row (exam-only) still joins', () => {
			const a = payload({
				streak: [streakRec(7, 7, '2026-07-09')],
				stats: activeDaysEndingOn('2026-07-08', 6) // D-7 … D-2, no row for D-1
			});
			const b = payload({
				streak: [streakRec(1, 1, D)],
				stats: activeDaysEndingOn(D, 1)
			});
			const { merged } = mergePayloads(a, b);
			expect(merged.streak[0].currentStreak).toBe(8);
			expect(mergePayloads(b, a).merged.streak).toEqual(merged.streak);
		});

		it('an older snapshot that is not connected by active days is not joined', () => {
			const a = payload({
				streak: [streakRec(30, 30, '2026-07-07')],
				stats: activeDaysEndingOn('2026-07-07', 30)
			});
			const b = payload({
				streak: [streakRec(1, 1, D)],
				stats: activeDaysEndingOn(D, 1)
			});
			const { merged } = mergePayloads(a, b);
			expect(merged.streak[0].currentStreak).toBe(1);
			expect(merged.streak[0].longestStreak).toBe(30);
			expect(mergePayloads(b, a).merged.streak).toEqual(merged.streak);
		});

		it('an older snapshot with an empty lastActiveDate never joins', () => {
			const a = payload({ streak: [streakRec(5, 5, '')] });
			const b = payload({
				streak: [streakRec(1, 1, D)],
				stats: activeDaysEndingOn(D, 1)
			});
			const { merged } = mergePayloads(a, b);
			expect(merged.streak[0].currentStreak).toBe(1);
			expect(mergePayloads(b, a).merged.streak).toEqual(merged.streak);
		});

		it('two never-active records stay at a streak of 0', () => {
			const a = payload({ streak: [streakRec(0, 0, '')] });
			const b = payload({ streak: [streakRec(0, 0, '')] });
			for (const { merged } of [mergePayloads(a, b), mergePayloads(b, a)]) {
				expect(merged.streak[0].currentStreak).toBe(0);
				expect(merged.streak[0].longestStreak).toBe(0);
				expect(merged.streak[0].lastActiveDate).toBe('');
			}
		});

		it('zero-XP lesson replays between two real days do not bridge them', () => {
			const [dMinus10, ...replayDays] = lastNDayKeys(11, new Date(`${D}T00:00:00`)).slice(0, 10);
			const a = payload({
				streak: [streakRec(1, 1, dMinus10)],
				stats: [
					stat(dMinus10, 10, 5, 1, 0),
					...replayDays.map((d) => stat(d, 0, 5, 1, 0)) // D-9 … D-1
				]
			});
			const b = payload({
				streak: [streakRec(1, 1, D)],
				stats: [stat(D, 10, 5, 1, 0)]
			});
			const { merged } = mergePayloads(a, b);
			expect(merged.streak[0].currentStreak).toBe(1);
			expect(mergePayloads(b, a).merged.streak).toEqual(merged.streak);
		});

		it('a reviews-only day (no XP) still counts as an active day', () => {
			const a = payload({
				streak: [streakRec(1, 1, '2026-07-08')],
				stats: [stat('2026-07-08', 5, 5, 0, 0), stat('2026-07-09', 0, 5, 0, 3)]
			});
			const b = payload({
				streak: [streakRec(1, 1, D)],
				stats: [stat(D, 10, 5, 1, 0)]
			});
			const { merged } = mergePayloads(a, b);
			expect(merged.streak[0].currentStreak).toBe(3);
			expect(mergePayloads(b, a).merged.streak).toEqual(merged.streak);
		});

		it('equal dates: biggest streak, fewest freezes available, most freezes used', () => {
			const a = payload({ streak: [streakRec(3, 3, D, 2, 0)] });
			const b = payload({ streak: [streakRec(10, 10, D, 1, 1)] });
			const { merged } = mergePayloads(a, b);
			expect(merged.streak[0].currentStreak).toBeGreaterThanOrEqual(10);
			expect(merged.streak[0].freezesAvailable).toBe(1);
			expect(merged.streak[0].freezesUsed).toBe(1);
			expect(mergePayloads(b, a).merged.streak).toEqual(merged.streak);
		});
	});

	describe('stats: a shared date keeps review XP from both devices', () => {
		// Local noon of 2026-07-10 in the test machine's own time zone, so todayKey(new Date(ts)) is DAY.
		const NOON = new Date(2026, 6, 10, 12, 0, 0).getTime();
		const DAY = todayKey(new Date(NOON));
		// `n` log rows on DAY, distinct per `tag`, one minute apart
		const logRows = (tag: string, n: number) =>
			Array.from({ length: n }, (_, i) => review(undefined, `${tag}${i}`, NOON + i * 60_000, 3));
		const statsOf = (p: BackupPayload) => p.stats;

		it('minutes and lessonsCompleted keep the maximum, never summed', () => {
			const local = payload({ stats: [stat('2026-07-01', 100, 30, 2, 5)] });
			const remote = payload({ stats: [stat('2026-07-01', 40, 60, 1, 8)] });
			const { merged } = mergePayloads(local, remote);
			expect(merged.stats).toHaveLength(1);
			const s = merged.stats[0];
			expect(s.minutes).toBe(60);
			expect(s.lessonsCompleted).toBe(2);
			// no log rows: reviewsDone is the larger count; xp is max(75, 0) + 5 * 8
			expect(s.reviewsDone).toBe(8);
			expect(s.xp).toBe(75 + 40);
		});

		it('reviews on one device and a lesson on the other both survive, in both directions', () => {
			const a = payload({ stats: [stat(DAY, 15, 3, 0, 3)], reviewLog: logRows('a', 3) });
			const b = payload({ stats: [stat(DAY, 40, 10, 1, 0)] });
			const ab = mergePayloads(a, b).merged;
			expect(ab.stats).toEqual([stat(DAY, 55, 10, 1, 3)]);
			expect(mergePayloads(b, a).merged.stats).toEqual(statsOf(ab));
		});

		it('both devices reviewed and did lessons: reviews are summed through the log, lessons by max', () => {
			const a = payload({ stats: [stat(DAY, 35, 5, 1, 3)], reviewLog: logRows('a', 3) });
			const b = payload({ stats: [stat(DAY, 80, 9, 2, 8)], reviewLog: logRows('b', 8) });
			const ab = mergePayloads(a, b).merged;
			expect(ab.stats).toEqual([stat(DAY, 40 + 55, 9, 2, 11)]);
			expect(mergePayloads(b, a).merged.stats).toEqual(statsOf(ab));
		});

		it('the same reviews on both sides are not counted twice', () => {
			const rows = logRows('a', 3);
			const a = payload({ stats: [stat(DAY, 15, 3, 0, 3)], reviewLog: rows });
			const b = payload({ stats: [stat(DAY, 15, 3, 0, 3)], reviewLog: structuredClone(rows) });
			expect(mergePayloads(a, b).merged.stats).toEqual([stat(DAY, 15, 3, 0, 3)]);
		});

		it('the day takes the lower of the two bounds on the combined review count', () => {
			// A counts 4 reviews but holds 9 rows; B counts 3 and holds 3 others. A's count plus B's
			// unseen rows is 7; B's count plus A's unseen rows is 12. The lower bound, 7, is the total.
			const a = payload({ stats: [stat(DAY, 20, 5, 0, 4)], reviewLog: logRows('a', 9) });
			const b = payload({ stats: [stat(DAY, 15, 5, 0, 3)], reviewLog: logRows('b', 3) });
			const ab = mergePayloads(a, b).merged;
			expect(ab.stats).toEqual([stat(DAY, 35, 5, 0, 7)]);
			expect(mergePayloads(b, a).merged.stats).toEqual(statsOf(ab));
		});

		it('importing the same file a second time changes nothing', () => {
			const a = payload({ stats: [stat(DAY, 15, 3, 0, 3)], reviewLog: logRows('a', 3) });
			const b = payload({ stats: [stat(DAY, 40, 10, 1, 0)] });
			const once = mergePayloads(a, b).merged;
			const twice = mergePayloads(once, b).merged;
			expect(twice.stats).toEqual(once.stats);
			expect(mergePayloads(twice, b).merged.stats).toEqual(once.stats);
		});

		it('never shows less XP than either side did', () => {
			const cases: [BackupPayload, BackupPayload][] = [
				[
					payload({ stats: [stat(DAY, 15, 3, 0, 3)], reviewLog: logRows('a', 3) }),
					payload({ stats: [stat(DAY, 40, 10, 1, 0)] })
				],
				[
					payload({ stats: [stat(DAY, 35, 5, 1, 3)], reviewLog: logRows('a', 3) }),
					payload({ stats: [stat(DAY, 80, 9, 2, 8)], reviewLog: logRows('b', 8) })
				],
				[
					payload({ stats: [stat(DAY, 100, 30, 2, 5)] }),
					payload({ stats: [stat(DAY, 40, 60, 1, 8)] })
				],
				[payload({ stats: [stat(DAY, 5, 0, 0, 3)] }), payload({ stats: [stat(DAY, 0, 0, 0, 0)] })]
			];
			for (const [l, r] of cases) {
				for (const [x, y] of [
					[l, r],
					[r, l]
				]) {
					const day = mergePayloads(x, y).merged.stats[0];
					expect(day.xp).toBeGreaterThanOrEqual(Math.max(l.stats[0].xp, r.stats[0].xp));
				}
			}
		});

		it('inconsistent input (fewer XP than its own reviews are worth) cannot go negative', () => {
			const a = payload({ stats: [stat(DAY, 5, 1, 0, 3)] });
			const b = payload({ stats: [stat(DAY, 0, 0, 0, 0)] });
			for (const [x, y] of [
				[a, b],
				[b, a]
			]) {
				const day = mergePayloads(x, y).merged.stats[0];
				expect(day.xp).toBeGreaterThanOrEqual(0);
				expect(day.xp).toBe(15);
				expect(day.reviewsDone).toBe(3);
			}
		});

		it('dates present on one side only are used as they are', () => {
			const a = payload({ stats: [stat(DAY, 7, 1, 0, 4)], reviewLog: logRows('a', 9) });
			const b = payload({ stats: [stat('2026-07-11', 40, 10, 1, 0)] });
			const byDate = new Map(mergePayloads(a, b).merged.stats.map((s) => [s.date, s]));
			expect(byDate.get(DAY)).toEqual(stat(DAY, 7, 1, 0, 4));
			expect(byDate.get('2026-07-11')).toEqual(stat('2026-07-11', 40, 10, 1, 0));
		});

		it('a device importing its own file changes nothing, even when the stats and log buckets disagree', () => {
			const rows = logRows('s', 5);
			const a = payload({ stats: [stat(DAY, 10, 2, 0, 2)], reviewLog: rows });
			const b = payload({ stats: [stat(DAY, 10, 2, 0, 2)], reviewLog: structuredClone(rows) });
			expect(mergePayloads(a, b).merged.stats).toEqual([stat(DAY, 10, 2, 0, 2)]);
		});

		it('a day that was one-sided and later becomes shared with the same rows stays unchanged', () => {
			// 20 XP / 4 reviews with nine rows on the day: the rows are not what the stats count
			const a = payload({ stats: [stat(DAY, 20, 2, 0, 4)], reviewLog: logRows('s', 9) });
			const first = mergePayloads(payload(), a).merged;
			expect(first.stats).toEqual([stat(DAY, 20, 2, 0, 4)]);
			expect(mergePayloads(first, a).merged.stats).toEqual([stat(DAY, 20, 2, 0, 4)]);
			expect(mergePayloads(a, first).merged.stats).toEqual([stat(DAY, 20, 2, 0, 4)]);
		});

		it('a negative reviewsDone (hand-edited file) neither inflates XP nor goes negative', () => {
			const a = payload({ stats: [stat(DAY, 10, 1, 0, -1000)] });
			const b = payload({ stats: [stat(DAY, 0, 0, 0, 0)] });
			for (const [x, y] of [
				[a, b],
				[b, a]
			]) {
				const day = mergePayloads(x, y).merged.stats[0];
				expect(day.xp).toBe(10);
				expect(day.reviewsDone).toBe(0);
			}
		});

		it('partly overlapping logs add only the rows each side lacks, in both directions', () => {
			const row = (cardId: string, i: number) => review(undefined, cardId, NOON + i * 60_000, 3);
			const [ra, rb, rc, rd, re] = ['a', 'b', 'c', 'd', 'e'].map(row);
			const a = payload({ stats: [stat(DAY, 15, 3, 0, 3)], reviewLog: [ra, rb, rc] });
			const b = payload({ stats: [stat(DAY, 20, 4, 0, 4)], reviewLog: [rb, rc, rd, re] });
			const ab = mergePayloads(a, b).merged.stats;
			expect(ab).toEqual([stat(DAY, 25, 4, 0, 5)]);
			expect(mergePayloads(b, a).merged.stats).toEqual(ab);
		});

		it('log rows from other days are not counted for this date', () => {
			const otherDay = review(undefined, 'z', NOON + 3 * 86_400_000, 3);
			const a = payload({ stats: [stat(DAY, 10, 1, 0, 2)], reviewLog: [otherDay] });
			const b = payload({ stats: [stat(DAY, 10, 1, 0, 2)] });
			expect(mergePayloads(a, b).merged.stats).toEqual([stat(DAY, 10, 1, 0, 2)]);
		});
	});

	it('skillProfile: higher updatedAt wins the whole record', () => {
		const local = payload({ skillProfile: [skillRec('reading', 'A1', 100)] });
		const remote = payload({ skillProfile: [skillRec('reading', 'B1', 200)] });
		const { merged } = mergePayloads(local, remote);
		expect(merged.skillProfile).toHaveLength(1);
		expect(merged.skillProfile[0].estimatedLevel).toBe('B1');
		expect(merged.skillProfile[0].updatedAt).toBe(200);
	});

	it('assessments: pass vs pass, later completedAt wins the whole record; summary counts new ones', () => {
		const local = payload({ assessments: [assessment('a1', 100, 70)] });
		const remote = payload({
			assessments: [assessment('a1', 200, 95), assessment('a2', 50)]
		});
		const { merged, summary } = mergePayloads(local, remote);
		expect(merged.assessments).toHaveLength(2);
		expect(merged.assessments.find((a) => a.assessmentId === 'a1')?.score).toBe(95);
		expect(summary.newAssessments).toBe(1);
	});

	describe('assessments: a pass survives a failed attempt', () => {
		const passed = () => assessment('a1', 1000, 90, { xpAwarded: 80 });
		const failed = () => assessment('a1', 2000, 40, { xpAwarded: 0, lastFailedAt: 2000 });

		it('keeps the earlier pass over a later failure and records lastFailedAt', () => {
			const { merged } = mergePayloads(
				payload({ assessments: [passed()] }),
				payload({ assessments: [failed()] })
			);
			expect(merged.assessments).toHaveLength(1);
			expect(merged.assessments[0]).toMatchObject({
				xpAwarded: 80,
				completedAt: 1000,
				lastFailedAt: 2000
			});
		});

		it('gives the same record whichever side holds the pass', () => {
			const a = payload({ assessments: [passed()] });
			const b = payload({ assessments: [failed()] });
			const ab = mergePayloads(a, b).merged.assessments;
			expect(ab).toEqual(mergePayloads(b, a).merged.assessments);
			expect(ab[0]).toMatchObject({ xpAwarded: 80, completedAt: 1000, lastFailedAt: 2000 });
		});

		it('both failed: later completedAt wins and lastFailedAt is the larger', () => {
			const l = assessment('a1', 100, 30, { xpAwarded: 0, lastFailedAt: 100 });
			const r = assessment('a1', 200, 50, { xpAwarded: 0, lastFailedAt: 200 });
			const { merged } = mergePayloads(
				payload({ assessments: [l] }),
				payload({ assessments: [r] })
			);
			expect(merged.assessments[0]).toMatchObject({
				score: 50,
				completedAt: 200,
				lastFailedAt: 200
			});
		});

		it('neither side has lastFailedAt: the merged record has no such key', () => {
			const { merged } = mergePayloads(
				payload({ assessments: [assessment('a1', 100)] }),
				payload({ assessments: [assessment('a1', 200)] })
			);
			expect(merged.assessments[0]).not.toHaveProperty('lastFailedAt');
		});
	});

	describe('summary.replaced counts shared records where the remote one wins', () => {
		it('counts a shared card whose remote last_review is later, not as a new card', () => {
			const local = payload({ srsCards: [card('c1', '2026-01-01T00:00:00.000Z')] });
			const remote = payload({ srsCards: [card('c1', '2026-02-01T00:00:00.000Z')] });
			const { summary } = mergePayloads(local, remote);
			expect(summary.replaced).toBe(1);
			expect(summary.newCards).toBe(0);
		});

		it('does not count a shared card when local is later', () => {
			const local = payload({ srsCards: [card('c1', '2026-02-01T00:00:00.000Z')] });
			const remote = payload({ srsCards: [card('c1', '2026-01-01T00:00:00.000Z')] });
			expect(mergePayloads(local, remote).summary.replaced).toBe(0);
		});

		it('is 0 for an empty remote and for a file identical to local', () => {
			const local = payload({
				progress: [prog('u1', 100)],
				srsCards: [card('c1', '2026-01-01T00:00:00.000Z')],
				skillProfile: [skillRec('reading', 'A1', 1)],
				assessments: [assessment('a1', 1)]
			});
			expect(mergePayloads(local, payload()).summary.replaced).toBe(0);
			expect(mergePayloads(local, structuredClone(local)).summary.replaced).toBe(0);
		});

		it('counts progress, skill profile and assessments the remote wins, once each', () => {
			const local = payload({
				progress: [prog('u1', 100)],
				skillProfile: [skillRec('reading', 'A1', 1)],
				assessments: [assessment('a1', 100, 40, { xpAwarded: 0, lastFailedAt: 100 })]
			});
			const remote = payload({
				progress: [prog('u1', 200)],
				skillProfile: [skillRec('reading', 'B1', 2)],
				assessments: [assessment('a1', 50, 90, { xpAwarded: 80 })] // pass beats later fail
			});
			expect(mergePayloads(local, remote).summary.replaced).toBe(3);
		});
	});

	it('settings: remote theme never overwrites local; celebratedMilestones is unioned', () => {
		const local = payload({
			settings: settings({ theme: 'dark', celebratedMilestones: [1, 2] })
		});
		const remote = payload({
			settings: settings({ theme: 'light', celebratedMilestones: [2, 3] })
		});
		const { merged } = mergePayloads(local, remote);
		expect(merged.settings?.theme).toBe('dark');
		expect(merged.settings?.celebratedMilestones?.slice().sort()).toEqual([1, 2, 3]);
	});

	it('empty remote leaves merged deep-equal to local and summary all zeros', () => {
		const local = payload({
			progress: [prog('u1', 100)],
			srsCards: [card('c1', '2026-01-01T00:00:00.000Z')],
			reviewLog: [review(1, 'c1', 1000, 3)],
			streak: [streakRec(1, 1, '2026-07-01')],
			stats: [stat('2026-07-01', 10, 5, 1, 1)],
			skillProfile: [skillRec('reading', 'A1', 1)],
			assessments: [assessment('a1', 1)],
			settings: settings()
		});
		const remote = payload();
		const { merged, summary } = mergePayloads(local, remote);
		expect(merged.progress).toEqual(local.progress);
		expect(merged.srsCards).toEqual(local.srsCards);
		expect(merged.reviewLog).toEqual(
			local.reviewLog.map((r) => {
				// eslint-disable-next-line @typescript-eslint/no-unused-vars -- dropping `id` to match mergePayloads' output shape
				const { id, ...rest } = r;
				return rest;
			})
		);
		expect(merged.streak).toEqual(local.streak);
		expect(merged.stats).toEqual(local.stats);
		expect(merged.skillProfile).toEqual(local.skillProfile);
		expect(merged.assessments).toEqual(local.assessments);
		expect(merged.settings).toEqual(local.settings);
		expect(summary).toEqual({
			newReviews: 0,
			newProgress: 0,
			newCards: 0,
			newAssessments: 0,
			newMistakes: 0,
			newPractice: 0,
			replaced: 0
		});
	});

	it('is symmetric on disjoint data: A⊕B and B⊕A contain the same records', () => {
		const a = payload({
			progress: [prog('u1', 100)],
			srsCards: [card('c1', '2026-01-01T00:00:00.000Z')],
			assessments: [assessment('a1', 10)]
		});
		const b = payload({
			progress: [prog('u2', 200)],
			srsCards: [card('c2', '2026-02-01T00:00:00.000Z')],
			assessments: [assessment('a2', 20)]
		});
		const { merged: ab } = mergePayloads(a, b);
		const { merged: ba } = mergePayloads(b, a);
		const byLesson = (p: BackupPayload) => p.progress.map((r) => r.lessonId).sort();
		const byCard = (p: BackupPayload) => p.srsCards.map((r) => r.cardId).sort();
		const byAssessment = (p: BackupPayload) => p.assessments.map((r) => r.assessmentId).sort();
		expect(byLesson(ab)).toEqual(byLesson(ba));
		expect(byCard(ab)).toEqual(byCard(ba));
		expect(byAssessment(ab)).toEqual(byAssessment(ba));
	});

	it('never mutates the local or remote inputs', () => {
		const local = payload({
			progress: [prog('u1', 100, 60)],
			srsCards: [card('c1', '2026-01-01T00:00:00.000Z', 3)],
			reviewLog: [review(1, 'c1', 1000, 3)],
			streak: [streakRec(1, 1, '2026-07-01')],
			stats: [stat('2026-07-01', 10, 5, 1, 1)],
			skillProfile: [skillRec('reading', 'A1', 1)],
			assessments: [assessment('a1', 1)],
			settings: settings({ celebratedMilestones: [1] })
		});
		const remote = payload({
			progress: [prog('u1', 200, 90)],
			srsCards: [card('c1', '2026-02-01T00:00:00.000Z', 9)],
			reviewLog: [review(2, 'c1', 2000, 4)],
			streak: [streakRec(9, 9, '2026-07-05')],
			stats: [stat('2026-07-01', 99, 99, 9, 9)],
			skillProfile: [skillRec('reading', 'B1', 99)],
			assessments: [assessment('a1', 99)],
			settings: settings({ celebratedMilestones: [2] })
		});
		const localSnapshot = JSON.parse(JSON.stringify(local));
		const remoteSnapshot = JSON.parse(JSON.stringify(remote));

		mergePayloads(local, remote);

		expect(local).toEqual(localSnapshot);
		expect(remote).toEqual(remoteSnapshot);
	});

	it('settings merge keeps the higher placedLevel across devices (ADR-9)', () => {
		const a = payload({ settings: settings({ placedLevel: 'A2' }) });
		const b = payload({ settings: settings({ placedLevel: 'B2' }) });
		expect(mergePayloads(a, b).merged.settings?.placedLevel).toBe('B2');
		expect(mergePayloads(b, a).merged.settings?.placedLevel).toBe('B2');

		const none = payload({ settings: settings() });
		expect(mergePayloads(none, a).merged.settings?.placedLevel).toBe('A2');
		expect(mergePayloads(a, none).merged.settings?.placedLevel).toBe('A2');
	});

	it('merges mistakes commutatively: resolve beats older miss, newer miss reopens older resolve', () => {
		const missedEarly = {
			id: 'a1-unit-01::ex-1',
			source: 'lesson' as const,
			unitId: 'a1-unit-01',
			exerciseId: 'ex-1',
			exerciseType: 'cloze',
			cefrLevel: 'A1' as const,
			lastWrongAnswer: 'suis',
			rubricRuleIds: ['r1'],
			missCount: 1,
			lastMissedAt: 100,
			resolvedAt: null
		};
		const resolvedLater = {
			...missedEarly,
			rubricRuleIds: ['r2'],
			missCount: 2,
			resolvedAt: 200
		};
		const reopened = {
			...missedEarly,
			lastWrongAnswer: 'es',
			missCount: 3,
			lastMissedAt: 300,
			resolvedAt: null
		};

		const ab = mergePayloads(
			payload({ mistakes: [missedEarly] }),
			payload({ mistakes: [resolvedLater] })
		).merged.mistakes[0];
		const ba = mergePayloads(
			payload({ mistakes: [resolvedLater] }),
			payload({ mistakes: [missedEarly] })
		).merged.mistakes[0];
		expect(ab.resolvedAt).toBe(200);
		expect(ab.missCount).toBe(2);
		expect(ab.rubricRuleIds.sort()).toEqual(['r1', 'r2']);
		expect(ba.resolvedAt).toBe(200);

		const re = mergePayloads(
			payload({ mistakes: [resolvedLater] }),
			payload({ mistakes: [reopened] })
		).merged.mistakes[0];
		expect(re.resolvedAt).toBeNull();
		expect(re.lastMissedAt).toBe(300);
		expect(re.missCount).toBe(3);
	});

	it('merges practiceProgress monotonically (ADR-9: keeps max bestScore, attempts, and latest lastXpDate)', () => {
		const a = {
			id: 'verb:etre:present',
			kind: 'verb_tense' as const,
			refId: 'etre:present',
			cefrLevel: 'A1' as const,
			bestScore: 95,
			attempts: 2,
			correctStreak: 3,
			updatedAt: 100,
			lastXpDate: '2026-12-20'
		};
		const b = {
			...a,
			bestScore: 70,
			attempts: 4,
			correctStreak: 1,
			updatedAt: 200,
			lastXpDate: '2026-12-21'
		};
		const { merged, summary } = mergePayloads(
			payload({ practiceProgress: [a] }),
			payload({ practiceProgress: [b] })
		);
		expect(merged.practiceProgress[0]).toEqual({
			...b,
			bestScore: 95,
			attempts: 4,
			correctStreak: 1,
			updatedAt: 200,
			lastXpDate: '2026-12-21'
		});
		expect(summary.replaced).toBe(1);
	});

	it('breaks equal-timestamp ties commutatively for mistakes and practiceProgress', () => {
		const mA = {
			id: 'a1-unit-01::ex-tie',
			source: 'lesson' as const,
			unitId: 'a1-unit-01',
			exerciseId: 'ex-tie',
			exerciseType: 'cloze',
			cefrLevel: 'A1' as const,
			lastWrongAnswer: 'Device-A-Wrong',
			rubricRuleIds: ['rule-z'],
			missCount: 1,
			lastMissedAt: 500,
			resolvedAt: null
		};
		const mB = {
			...mA,
			lastWrongAnswer: 'Device-B-Wrong',
			rubricRuleIds: ['rule-a'],
			lastMissedAt: 400,
			resolvedAt: 500
		};
		const mab = mergePayloads(payload({ mistakes: [mA] }), payload({ mistakes: [mB] })).merged
			.mistakes[0];
		const mba = mergePayloads(payload({ mistakes: [mB] }), payload({ mistakes: [mA] })).merged
			.mistakes[0];
		expect(mab).toEqual(mba);
		expect(mab?.rubricRuleIds).toEqual(['rule-a', 'rule-z']);

		const pA = {
			id: 'verb:etre:present',
			kind: 'verb_tense' as const,
			refId: 'etre:present',
			cefrLevel: 'A1' as const,
			bestScore: 80,
			attempts: 2,
			correctStreak: 3,
			updatedAt: 900
		};
		const pB = {
			...pA,
			cefrLevel: 'A2' as const,
			bestScore: 90,
			attempts: 4,
			correctStreak: 5,
			updatedAt: 900
		};
		const pab = mergePayloads(
			payload({ practiceProgress: [pA] }),
			payload({ practiceProgress: [pB] })
		).merged.practiceProgress[0];
		const pba = mergePayloads(
			payload({ practiceProgress: [pB] }),
			payload({ practiceProgress: [pA] })
		).merged.practiceProgress[0];
		expect(pab).toEqual(pba);
	});

	it('merges mistake rubricRuleIds associatively across 3 devices even past the 20-rule cap', () => {
		const base = {
			id: 'b1-unit-01::ex-write',
			source: 'lesson' as const,
			unitId: 'b1-unit-01',
			exerciseId: 'ex-write',
			exerciseType: 'writing',
			cefrLevel: 'B1' as const,
			lastWrongAnswer: 'err',
			missCount: 1,
			resolvedAt: null
		};
		const makeRules = (prefix: string, count: number) =>
			Array.from({ length: count }, (_, i) => `${prefix}-${String(i).padStart(2, '0')}`);

		const m1 = { ...base, lastMissedAt: 2000, rubricRuleIds: makeRules('d1', 12) };
		const m2 = { ...base, lastMissedAt: 3000, rubricRuleIds: makeRules('d2', 12) };
		const m3 = { ...base, lastMissedAt: 1000, rubricRuleIds: makeRules('d3', 12) };

		const m12 = mergePayloads(payload({ mistakes: [m1] }), payload({ mistakes: [m2] })).merged;
		const left = mergePayloads(m12, payload({ mistakes: [m3] })).merged.mistakes[0];

		const m23 = mergePayloads(payload({ mistakes: [m2] }), payload({ mistakes: [m3] })).merged;
		const right = mergePayloads(payload({ mistakes: [m1] }), m23).merged.mistakes[0];

		expect(left).toEqual(right);
		expect(left?.rubricRuleIds).toHaveLength(20);
	});

	it('counts newly added mistakes and practiceProgress in MergeSummary for sync preview', () => {
		const remote = payload({
			mistakes: [
				{
					id: 'a1-unit-01::ex-new',
					source: 'lesson',
					unitId: 'a1-unit-01',
					exerciseId: 'ex-new',
					exerciseType: 'cloze',
					cefrLevel: 'A1',
					lastWrongAnswer: 'x',
					rubricRuleIds: [],
					missCount: 1,
					lastMissedAt: 100,
					resolvedAt: null
				}
			],
			practiceProgress: [
				{
					id: 'verb:avoir:present',
					kind: 'verb_tense',
					refId: 'avoir:present',
					cefrLevel: 'A1',
					bestScore: 90,
					attempts: 1,
					correctStreak: 2,
					updatedAt: 100
				}
			]
		});
		const { summary } = mergePayloads(payload(), remote);
		expect(summary.newMistakes).toBe(1);
		expect(summary.newPractice).toBe(1);
	});
});
