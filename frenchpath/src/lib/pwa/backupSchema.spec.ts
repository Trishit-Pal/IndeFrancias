// src/lib/pwa/backupSchema.spec.ts
import { describe, it, expect } from 'vitest';
import { backupPayloadSchema, backupFileSchema, CURRENT_BACKUP_VERSION } from './backupSchema';

const emptyPayload = {
	settings: null,
	progress: [],
	srsCards: [],
	reviewLog: [],
	streak: [],
	stats: [],
	skillProfile: []
};

describe('backupSchema', () => {
	it('accepts a well-formed empty payload', () => {
		expect(backupPayloadSchema.safeParse(emptyPayload).success).toBe(true);
	});

	it('rejects a payload with a malformed progress record', () => {
		const bad = { ...emptyPayload, progress: [{ lessonId: 'x' }] };
		expect(backupPayloadSchema.safeParse(bad).success).toBe(false);
	});

	it('rejects a file whose schemaVersion is not the current one', () => {
		const file = { schemaVersion: 1, exportedAt: 'now', checksum: 'x', payload: emptyPayload };
		expect(backupFileSchema.safeParse(file).success).toBe(false);
		expect(CURRENT_BACKUP_VERSION).toBe(4);
	});

	it('accepts v3 profile fields on settings', () => {
		const payload = {
			...emptyPayload,
			settings: {
				uiLanguage: 'en',
				targetRetention: 0.9,
				dailyGoalXp: 50,
				ttsVoice: null,
				audioSpeed: 1,
				theme: 'system',
				reduceMotion: false,
				persistGranted: false,
				onboarded: true,
				nativeLanguage: 'hi',
				learningGoal: 'general',
				targetExamDate: null,
				dailyGoalPreset: 'regular',
				showFrenchTips: true,
				celebrationLevel: 'full',
				syncEnabled: false,
				revisionNotifications: false,
				difficultyTier: 'regular'
			}
		};
		expect(backupPayloadSchema.safeParse(payload).success).toBe(true);
	});

	it('rejects negative dailyGoalXp in settings', () => {
		const bad = {
			...emptyPayload,
			settings: {
				uiLanguage: 'en',
				targetRetention: 0.9,
				dailyGoalXp: -1,
				ttsVoice: null,
				audioSpeed: 1,
				theme: 'system',
				reduceMotion: false,
				persistGranted: false,
				onboarded: true
			}
		};
		expect(backupPayloadSchema.safeParse(bad).success).toBe(false);
	});

	describe('tolerant language fields', () => {
		const settings = {
			uiLanguage: 'en',
			targetRetention: 0.9,
			dailyGoalXp: 50,
			ttsVoice: null,
			audioSpeed: 1,
			theme: 'system',
			reduceMotion: false,
			persistGranted: false,
			onboarded: true
		};
		const parse = (patch: Record<string, unknown>) =>
			backupPayloadSchema.safeParse({ ...emptyPayload, settings: { ...settings, ...patch } });

		it('reads an unknown uiLanguage as en', () => {
			const r = parse({ uiLanguage: 'xx' });
			expect(r.success).toBe(true);
			expect(r.data?.settings?.uiLanguage).toBe('en');
		});

		it('reads an unknown nativeLanguage as undefined', () => {
			const r = parse({ nativeLanguage: 'xx' });
			expect(r.success).toBe(true);
			expect(r.data?.settings?.nativeLanguage).toBeUndefined();
		});

		it('keeps recognised languages', () => {
			const r = parse({ uiLanguage: 'hi', nativeLanguage: 'pa' });
			expect(r.data?.settings?.uiLanguage).toBe('hi');
			expect(r.data?.settings?.nativeLanguage).toBe('pa');
		});

		it('keeps ml as native and interface language', () => {
			const r = parse({ uiLanguage: 'ml', nativeLanguage: 'ml' });
			expect(r.data?.settings?.uiLanguage).toBe('ml');
			expect(r.data?.settings?.nativeLanguage).toBe('ml');
		});

		it('still rejects other invalid settings fields', () => {
			expect(parse({ theme: 'neon' }).success).toBe(false);
		});
	});

	it('rejects progress score above 100', () => {
		const bad = {
			...emptyPayload,
			progress: [
				{
					lessonId: 'x',
					status: 'completed',
					score: 150,
					attempts: 1,
					lastVisited: 1,
					cefrLevel: 'A1'
				}
			]
		};
		expect(backupPayloadSchema.safeParse(bad).success).toBe(false);
	});

	it('rejects SRS card with invalid ISO date', () => {
		const bad = {
			...emptyPayload,
			srsCards: [
				{
					cardId: 'c',
					contentId: 'x',
					cefrLevel: 'A1',
					skill: 'reading',
					due: 'not-a-date',
					stability: 1,
					difficulty: 5,
					elapsed_days: 0,
					scheduled_days: 0,
					learning_steps: 0,
					reps: 0,
					lapses: 0,
					state: 0,
					schedulerVersion: '6'
				}
			]
		};
		// An invalid date would silently drop the card from the due index, so reject it here.
		expect(backupPayloadSchema.safeParse(bad).success).toBe(false);
	});

	it('rejects unknown top-level keys on backup file', () => {
		const file = {
			schemaVersion: CURRENT_BACKUP_VERSION,
			exportedAt: 'now',
			checksum: 'x',
			payload: emptyPayload,
			malicious: true
		};
		expect(backupFileSchema.safeParse(file).success).toBe(false);
	});

	it('rejects negative counters, invalid review grades/states, and malformed stats dates', () => {
		expect(
			backupPayloadSchema.safeParse({
				...emptyPayload,
				stats: [{ date: 'not-a-date', xp: 10, minutes: 1, lessonsCompleted: 0, reviewsDone: 0 }]
			}).success
		).toBe(false);

		expect(
			backupPayloadSchema.safeParse({
				...emptyPayload,
				stats: [{ date: '2026-06-01', xp: -5, minutes: 1, lessonsCompleted: 0, reviewsDone: 0 }]
			}).success
		).toBe(false);

		expect(
			backupPayloadSchema.safeParse({
				...emptyPayload,
				progress: [
					{
						lessonId: 'a1-unit-01',
						status: 'completed',
						score: 80,
						attempts: -1,
						lastVisited: 1,
						cefrLevel: 'A1'
					}
				]
			}).success
		).toBe(false);

		for (const badGrade of [0, 5, 2.5]) {
			expect(
				backupPayloadSchema.safeParse({
					...emptyPayload,
					reviewLog: [
						{
							cardId: 'u1:c1',
							ts: 1,
							grade: badGrade,
							state: 2,
							stability: 1,
							difficulty: 5,
							elapsedDays: 0,
							scheduledDays: 1
						}
					]
				}).success
			).toBe(false);
		}
	});

	it('rejects duplicate primary keys within store arrays', () => {
		const progRow = {
			lessonId: 'a1-unit-01',
			status: 'completed',
			score: 80,
			attempts: 1,
			lastVisited: 1,
			cefrLevel: 'A1'
		};
		expect(
			backupPayloadSchema.safeParse({ ...emptyPayload, progress: [progRow, progRow] }).success
		).toBe(false);

		const statRow = {
			date: '2026-06-01',
			xp: 20,
			minutes: 2,
			lessonsCompleted: 1,
			reviewsDone: 0
		};
		expect(
			backupPayloadSchema.safeParse({ ...emptyPayload, stats: [statRow, statRow] }).success
		).toBe(false);

		const assessRow = {
			assessmentId: 'checkpoint:g1',
			kind: 'unit_checkpoint',
			refId: 'g1',
			score: 90,
			xpAwarded: 60,
			completedAt: 100
		};
		expect(
			backupPayloadSchema.safeParse({ ...emptyPayload, assessments: [assessRow, assessRow] })
				.success
		).toBe(false);
	});

	it('rejects prototype-pollution keys on strict backup envelope', () => {
		const crafted = JSON.parse(
			`{"schemaVersion":4,"exportedAt":"now","checksum":"x","payload":${JSON.stringify(emptyPayload)},"__proto__":{"polluted":true}}`
		);
		expect(backupFileSchema.safeParse(crafted).success).toBe(false);
		expect(({} as Record<string, unknown>).polluted).toBeUndefined();
	});

	it('validates mistakes and practiceProgress records, rejecting duplicate ids and out-of-range fields', () => {
		const mistakeRow = {
			id: 'a1-unit-01::ex-1',
			source: 'lesson' as const,
			unitId: 'a1-unit-01',
			exerciseId: 'ex-1',
			exerciseType: 'cloze',
			cefrLevel: 'A1' as const,
			lastWrongAnswer: 'suis',
			rubricRuleIds: ['avoir-age'],
			missCount: 2,
			lastMissedAt: 1000,
			resolvedAt: null
		};
		const practiceRow = {
			id: 'verb:etre:present',
			kind: 'verb_tense' as const,
			refId: 'etre:present',
			cefrLevel: 'A1' as const,
			bestScore: 88,
			attempts: 2,
			correctStreak: 2,
			updatedAt: 2000,
			lastXpDate: '2026-12-21'
		};

		expect(
			backupPayloadSchema.safeParse({
				...emptyPayload,
				mistakes: [mistakeRow],
				practiceProgress: [practiceRow]
			}).success
		).toBe(true);
		expect(
			backupPayloadSchema.safeParse({ ...emptyPayload, mistakes: [mistakeRow, mistakeRow] }).success
		).toBe(false);
		expect(
			backupPayloadSchema.safeParse({
				...emptyPayload,
				practiceProgress: [practiceRow, practiceRow]
			}).success
		).toBe(false);
		expect(
			backupPayloadSchema.safeParse({
				...emptyPayload,
				mistakes: [{ ...mistakeRow, missCount: 0 }]
			}).success
		).toBe(false);
		expect(
			backupPayloadSchema.safeParse({
				...emptyPayload,
				mistakes: [{ ...mistakeRow, lastWrongAnswer: 'x'.repeat(513) }]
			}).success
		).toBe(false);
		expect(
			backupPayloadSchema.safeParse({
				...emptyPayload,
				practiceProgress: [{ ...practiceRow, bestScore: 101 }]
			}).success
		).toBe(false);
		expect(
			backupPayloadSchema.safeParse({
				...emptyPayload,
				practiceProgress: [{ ...practiceRow, lastXpDate: '2026-99-99' }]
			}).success
		).toBe(false);
	});

	it('rejects invalid FSRS memory states that would crash ts-fsrs', () => {
		const baseCard = {
			cardId: 'a1-unit-01:c1',
			contentId: 'c1',
			cefrLevel: 'A1' as const,
			skill: 'reading' as const,
			due: '2026-06-01T00:00:00.000Z',
			stability: 1,
			difficulty: 0.5,
			elapsed_days: 0,
			scheduled_days: 1,
			learning_steps: 0,
			reps: 1,
			lapses: 0,
			state: 2,
			schedulerVersion: 'fsrs-5'
		};
		expect(backupPayloadSchema.safeParse({ ...emptyPayload, srsCards: [baseCard] }).success).toBe(
			false
		);
		expect(
			backupPayloadSchema.safeParse({
				...emptyPayload,
				srsCards: [{ ...baseCard, difficulty: 5, stability: 0 }]
			}).success
		).toBe(false);
		expect(
			backupPayloadSchema.safeParse({
				...emptyPayload,
				srsCards: [{ ...baseCard, difficulty: 0, stability: 0 }]
			}).success
		).toBe(true);
		expect(
			backupPayloadSchema.safeParse({
				...emptyPayload,
				srsCards: [{ ...baseCard, difficulty: 5, stability: 2 }]
			}).success
		).toBe(true);
	});

	it('rejects non-calendar YYYY-MM-DD keys and out-of-range epoch timestamps', () => {
		expect(
			backupPayloadSchema.safeParse({
				...emptyPayload,
				stats: [
					{
						date: '2025-99-99',
						xp: 10,
						minutes: 5,
						lessonsCompleted: 1,
						reviewsDone: 0
					}
				]
			}).success
		).toBe(false);
		expect(
			backupPayloadSchema.safeParse({
				...emptyPayload,
				stats: [
					{
						date: '2025-02-31',
						xp: 10,
						minutes: 5,
						lessonsCompleted: 1,
						reviewsDone: 0
					}
				]
			}).success
		).toBe(false);
		expect(
			backupPayloadSchema.safeParse({
				...emptyPayload,
				reviewLog: [
					{
						cardId: 'a1-unit-01:c1',
						ts: 1e20,
						grade: 3,
						state: 2,
						stability: 2,
						difficulty: 5,
						elapsedDays: 1,
						scheduledDays: 4
					}
				]
			}).success
		).toBe(false);
	});
});

describe('backupSchema ceilings', () => {
	const settings = {
		uiLanguage: 'en',
		targetRetention: 0.9,
		dailyGoalXp: 50,
		ttsVoice: null,
		audioSpeed: 1,
		theme: 'system',
		reduceMotion: false,
		persistGranted: false,
		onboarded: true
	};
	const accepts = (p: object) => backupPayloadSchema.safeParse({ ...emptyPayload, ...p }).success;
	const row = (n: number) => Array.from({ length: n }, (_, i) => i);

	it('bounds ttsVoice at 256 characters', () => {
		expect(accepts({ settings: { ...settings, ttsVoice: 'v'.repeat(256) } })).toBe(true);
		expect(accepts({ settings: { ...settings, ttsVoice: 'v'.repeat(257) } })).toBe(false);
	});

	it('bounds date text fields at 64 characters', () => {
		expect(accepts({ settings: { ...settings, targetExamDate: 'd'.repeat(65) } })).toBe(false);
		expect(accepts({ settings: { ...settings, lastExportAt: 'd'.repeat(65) } })).toBe(false);
	});

	it('bounds celebratedMilestones at 50 and confidenceSnapshots at 100', () => {
		expect(accepts({ settings: { ...settings, celebratedMilestones: row(50) } })).toBe(true);
		expect(accepts({ settings: { ...settings, celebratedMilestones: row(51) } })).toBe(false);
		const snaps = (n: number) =>
			row(n).map((index) => ({ unitId: 'u', index, choice: 'ok' as const }));
		expect(accepts({ settings: { ...settings, confidenceSnapshots: snaps(100) } })).toBe(true);
		expect(accepts({ settings: { ...settings, confidenceSnapshots: snaps(101) } })).toBe(false);
	});

	it('bounds identifier strings at 128 characters', () => {
		const progress = (lessonId: string) => [
			{
				lessonId,
				status: 'available',
				score: 0,
				attempts: 0,
				lastVisited: 0,
				cefrLevel: 'A1'
			}
		];
		expect(accepts({ progress: progress('l'.repeat(128)) })).toBe(true);
		expect(accepts({ progress: progress('l'.repeat(129)) })).toBe(false);
		const assessment = (assessmentId: string, refId: string) => [
			{ assessmentId, kind: 'delf_mock', refId, score: 1, xpAwarded: 0, completedAt: 1 }
		];
		expect(accepts({ assessments: assessment('a'.repeat(129), 'r') })).toBe(false);
		expect(accepts({ assessments: assessment('a', 'r'.repeat(129)) })).toBe(false);
	});

	it('bounds per-store row counts', () => {
		const skills = (n: number) =>
			row(n).map(() => ({ skill: 'reading', estimatedLevel: 'A1', updatedAt: 1 }));
		const skillIssues = backupPayloadSchema.safeParse({
			...emptyPayload,
			skillProfile: skills(11)
		});
		expect(skillIssues.error?.issues.some((i) => i.code === 'too_big')).toBe(true);

		const reviews = (n: number) =>
			row(n).map((i) => ({
				cardId: 'c',
				ts: i,
				grade: 3,
				state: 2,
				stability: 1,
				difficulty: 5,
				elapsedDays: 0,
				scheduledDays: 0
			}));
		expect(accepts({ reviewLog: reviews(1000) })).toBe(true);
		const tooMany = backupPayloadSchema.safeParse({ ...emptyPayload, reviewLog: reviews(500_001) });
		expect(tooMany.success).toBe(false);
		expect(tooMany.error?.issues.some((i) => i.code === 'too_big')).toBe(true);
	});
});
