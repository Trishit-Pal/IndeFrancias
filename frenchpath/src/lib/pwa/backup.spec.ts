import { describe, it, expect, beforeEach, vi } from 'vitest';
import { getDB, resetDatabase } from '../db';
import * as srsRepo from '../db/repositories/srs';
import * as progressRepo from '../db/repositories/progress';
import * as settingsRepo from '../db/repositories/settings';
import * as assessmentsRepo from '../db/repositories/assessments';
import * as reviewLogRepo from '../db/repositories/reviewLog';
import * as mistakesRepo from '../db/repositories/mistakes';
import * as practiceProgressRepo from '../db/repositories/practiceProgress';
import { createSrsCard } from '../srs/fsrs';
import {
	exportBackup,
	importBackup,
	previewBackup,
	replaceAllData,
	validateAndParseBackup,
	hasDataToLose,
	MAX_BACKUP_BYTES
} from './backup';
import { sha256Hex } from './checksum';
import { CURRENT_BACKUP_VERSION } from './backupSchema';
import { ONBOARDED_HINT_KEY } from './settingsMirrors';
import { THEME_STORAGE_KEY } from '../theme/apply';
import { localStorageKey as PARAGLIDE_LOCALE_KEY } from '../paraglide/runtime';

beforeEach(async () => {
	await resetDatabase();
});

describe('backup export/import', () => {
	it('round-trips data and revives Date fields on SRS cards', async () => {
		const now = new Date('2026-01-01T00:00:00Z');
		await srsRepo.putCard(
			createSrsCard({ cardId: 'u:1', contentId: '1', cefrLevel: 'A1', skill: 'reading', now })
		);
		await progressRepo.putProgress({
			lessonId: 'u',
			status: 'completed',
			score: 90,
			attempts: 1,
			lastVisited: 123,
			cefrLevel: 'A1'
		});
		await settingsRepo.saveSettings({ dailyGoalXp: 42 });

		const json = await exportBackup();
		await resetDatabase();
		expect(await srsRepo.getAllCards()).toHaveLength(0);

		await importBackup(json);

		const cards = await srsRepo.getAllCards();
		expect(cards).toHaveLength(1);
		expect(cards[0].due instanceof Date).toBe(true);
		expect((await progressRepo.getProgress('u'))?.score).toBe(90);
		expect((await settingsRepo.getSettings()).dailyGoalXp).toBe(42);
	});

	it('round-trips lastExportAt through a backup', async () => {
		await settingsRepo.saveSettings({ lastExportAt: '2026-01-01T00:00:00.000Z' });
		const json = await exportBackup();
		await resetDatabase();
		await importBackup(json);
		expect((await settingsRepo.getSettings()).lastExportAt).toBe('2026-01-01T00:00:00.000Z');
	});

	it('still imports an older backup that has no lastExportAt', async () => {
		await settingsRepo.saveSettings({ dailyGoalXp: 42 });
		const file = JSON.parse(await exportBackup());
		delete file.payload.settings.lastExportAt;
		file.checksum = await sha256Hex(JSON.stringify(file.payload));
		await resetDatabase();
		await importBackup(JSON.stringify(file));
		const settings = await settingsRepo.getSettings();
		expect(settings.dailyGoalXp).toBe(42);
		expect(settings.lastExportAt).toBeNull();
	});

	it('hasDataToLose is false on a fresh database and true once progress exists', async () => {
		expect(await hasDataToLose()).toBe(false);
		await progressRepo.putProgress({
			lessonId: 'u',
			status: 'completed',
			score: 90,
			attempts: 1,
			lastVisited: 1,
			cefrLevel: 'A1'
		});
		expect(await hasDataToLose()).toBe(true);
	});

	it('hasDataToLose is true when only SRS cards exist', async () => {
		await srsRepo.putCard(
			createSrsCard({
				cardId: 'u:1',
				contentId: '1',
				cefrLevel: 'A1',
				skill: 'reading',
				now: new Date('2026-01-01T00:00:00Z')
			})
		);
		expect(await hasDataToLose()).toBe(true);
	});

	it('rejects an unsupported backup version', async () => {
		await expect(importBackup(JSON.stringify({ version: 999 }))).rejects.toMatchObject({
			name: 'DataFileError',
			code: 'backup_version_unsupported'
		});
		await expect(importBackup(JSON.stringify({ schemaVersion: 1.5 }))).rejects.toMatchObject({
			name: 'DataFileError',
			code: 'backup_version_unsupported'
		});
	});

	it('rejects non-object JSON literals with typed backup_invalid error', async () => {
		await expect(importBackup('null')).rejects.toMatchObject({
			name: 'DataFileError',
			code: 'backup_invalid'
		});
		await expect(importBackup('[]')).rejects.toMatchObject({
			name: 'DataFileError',
			code: 'backup_invalid'
		});
	});

	it('rejects a tampered checksum and leaves existing data intact', async () => {
		await progressRepo.putProgress({
			lessonId: 'keep',
			status: 'completed',
			score: 80,
			attempts: 1,
			lastVisited: 1,
			cefrLevel: 'A1'
		});
		const json = await exportBackup();
		const file = JSON.parse(json);
		file.checksum = 'deadbeef'; // tamper
		await expect(importBackup(JSON.stringify(file))).rejects.toThrow(/checksum|integrity/i);
		// existing data must NOT have been cleared
		expect((await progressRepo.getProgress('keep'))?.score).toBe(80);
	});

	it('rejects a malformed record without clearing existing data', async () => {
		await progressRepo.putProgress({
			lessonId: 'keep',
			status: 'completed',
			score: 80,
			attempts: 1,
			lastVisited: 1,
			cefrLevel: 'A1'
		});
		const json = await exportBackup();
		const file = JSON.parse(json);
		file.payload.progress = [{ lessonId: 5 }]; // wrong shape
		file.checksum = await sha256Hex(JSON.stringify(file.payload));
		await expect(importBackup(JSON.stringify(file))).rejects.toThrow(/invalid/i);
		expect((await progressRepo.getProgress('keep'))?.score).toBe(80);
	});

	it('restores a legacy v1 backup via migration', async () => {
		const legacy = {
			version: 1,
			exportedAt: '2026-01-01T00:00:00.000Z',
			settings: null,
			progress: [
				{
					lessonId: 'old',
					status: 'completed',
					score: 70,
					attempts: 1,
					lastVisited: 1,
					cefrLevel: 'A1'
				}
			],
			srsCards: [],
			reviewLog: [],
			streak: [],
			stats: [],
			skillProfile: []
		};
		await importBackup(JSON.stringify(legacy));
		expect((await progressRepo.getProgress('old'))?.score).toBe(70);
	});

	it('rejects empty and invalid JSON before touching the database', async () => {
		await progressRepo.putProgress({
			lessonId: 'keep',
			status: 'completed',
			score: 80,
			attempts: 1,
			lastVisited: 1,
			cefrLevel: 'A1'
		});
		await expect(importBackup('')).rejects.toThrow(/empty/i);
		await expect(importBackup('{not json')).rejects.toThrow(/valid JSON/i);
		expect((await progressRepo.getProgress('keep'))?.score).toBe(80);
	});

	it('rejects truncated JSON mid-object', async () => {
		await expect(importBackup('{"schemaVersion":2,"payload":{')).rejects.toThrow(/valid JSON/i);
	});

	it('rejects oversized backups before parsing', async () => {
		const huge = 'x'.repeat(MAX_BACKUP_BYTES + 1);
		await expect(importBackup(huge)).rejects.toThrow(/too large/i);
	});

	it('preserves checksum identity on export → re-import round-trip', async () => {
		await progressRepo.putProgress({
			lessonId: 'rt',
			status: 'completed',
			score: 100,
			attempts: 1,
			lastVisited: 1,
			cefrLevel: 'A1'
		});
		const exported = await exportBackup();
		const parsed = JSON.parse(exported);
		expect(parsed.schemaVersion).toBe(CURRENT_BACKUP_VERSION);
		const recomputed = await sha256Hex(JSON.stringify(parsed.payload));
		expect(parsed.checksum).toBe(recomputed);
		await resetDatabase();
		await importBackup(exported);
		expect((await progressRepo.getProgress('rt'))?.score).toBe(100);
	});

	it('rejects unknown top-level keys on v2 files', async () => {
		const json = await exportBackup();
		const file = JSON.parse(json);
		file.extraKey = 'hostile';
		file.checksum = await sha256Hex(JSON.stringify(file.payload));
		await expect(importBackup(JSON.stringify(file))).rejects.toThrow(/invalid/i);
	});

	it('rejects concurrent import attempts', async () => {
		const json = await exportBackup();
		const first = importBackup(json);
		await expect(importBackup(json)).rejects.toThrow(/already in progress/i);
		await first;
	});

	it('previewBackup returns counts without mutating the database', async () => {
		await progressRepo.putProgress({
			lessonId: 'p1',
			status: 'completed',
			score: 90,
			attempts: 1,
			lastVisited: 1,
			cefrLevel: 'A1'
		});
		const json = await exportBackup();
		const preview = await previewBackup(json);
		expect(preview.lessonCount).toBe(1);
		expect(preview.exportedAt).toBeTruthy();
	});

	it('hasDataToLose is true when only practiceProgress or mistakes exist', async () => {
		await practiceProgressRepo.putPracticeProgress({
			id: 'verb:etre:present',
			kind: 'verb_tense',
			refId: 'etre:present',
			cefrLevel: 'A1',
			bestScore: 80,
			attempts: 1,
			correctStreak: 1,
			updatedAt: 100
		});
		expect(await hasDataToLose()).toBe(true);
		await resetDatabase();
		await mistakesRepo.putMistake({
			id: 'a1-unit-01::ex-1',
			source: 'lesson',
			unitId: 'a1-unit-01',
			exerciseId: 'ex-1',
			exerciseType: 'cloze',
			cefrLevel: 'A1',
			lastWrongAnswer: 'suis',
			rubricRuleIds: [],
			missCount: 1,
			lastMissedAt: 100,
			resolvedAt: null
		});
		expect(await hasDataToLose()).toBe(true);
	});

	it('round-trips mistakes and practiceProgress stores in v4 backups', async () => {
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
		await practiceProgressRepo.putPracticeProgress({
			id: 'verb:etre:present',
			kind: 'verb_tense',
			refId: 'etre:present',
			cefrLevel: 'A1',
			bestScore: 95,
			attempts: 3,
			correctStreak: 2,
			updatedAt: 2000,
			lastXpDate: '2026-12-21'
		});
		const json = await exportBackup();
		await resetDatabase();
		await importBackup(json);
		expect((await mistakesRepo.getMistake('a1-unit-01::ex-1'))?.missCount).toBe(2);
		expect((await practiceProgressRepo.getPracticeProgress('verb:etre:present'))?.bestScore).toBe(
			95
		);
	});

	it('round-trips assessments store', async () => {
		await assessmentsRepo.saveAssessment({
			assessmentId: 'checkpoint:g1',
			kind: 'unit_checkpoint',
			refId: 'g1',
			score: 85,
			xpAwarded: 80,
			completedAt: Date.now()
		});
		const json = await exportBackup();
		await resetDatabase();
		await importBackup(json);
		const list = await assessmentsRepo.listAssessments();
		expect(list).toHaveLength(1);
		expect(list[0]?.assessmentId).toBe('checkpoint:g1');
	});

	it('previewBackup rejects schema-invalid payload after checksum', async () => {
		const json = await exportBackup();
		const file = JSON.parse(json);
		file.payload.progress = [{ lessonId: 5 }];
		file.checksum = await sha256Hex(JSON.stringify(file.payload));
		await expect(previewBackup(JSON.stringify(file))).rejects.toThrow(/invalid/i);
	});

	it('exports compact JSON with no indentation or newlines', async () => {
		await progressRepo.putProgress({
			lessonId: 'c',
			status: 'completed',
			score: 90,
			attempts: 1,
			lastVisited: 1,
			cefrLevel: 'A1'
		});
		expect(await exportBackup()).not.toContain('\n');
	});

	it('restores its own export after a year of reviews (20k logs)', async () => {
		const db = await getDB();
		const tx = db.transaction('reviewLog', 'readwrite');
		for (let i = 0; i < 20_000; i++) {
			void tx.store.add({
				cardId: `a1-unit-01:vocab-${i % 356}`,
				ts: 1_700_000_000_000 + i * 60_000,
				grade: 3,
				state: 2,
				stability: 12.345678,
				difficulty: 5.4321,
				elapsedDays: 3,
				scheduledDays: 7,
				reviewDurationMs: 4200
			});
		}
		await tx.done;

		const json = await exportBackup();
		await resetDatabase();
		await importBackup(json);

		expect(await (await getDB()).count('reviewLog')).toBe(20_000);
	}, 60_000);

	it('rolls back a restore whose write fails inside the transaction', async () => {
		await progressRepo.putProgress({
			lessonId: 'keep',
			status: 'completed',
			score: 80,
			attempts: 1,
			lastVisited: 1,
			cefrLevel: 'A1'
		});
		const db = await getDB();
		const entry = { cardId: 'u:1', ts: 1, grade: 3, state: 2, stability: 1, difficulty: 5 };
		await db.add('reviewLog', { ...entry, elapsedDays: 0, scheduledDays: 1 });
		await db.add('reviewLog', { ...entry, elapsedDays: 0, scheduledDays: 1 });
		const file = JSON.parse(await exportBackup());
		// Valid file with two distinct days; the spy forces a mid-transaction key collision
		// after all stores were cleared (simulating an async write/quota error inside the tx).
		const day1 = { date: '2026-01-01', xp: 1, minutes: 1, lessonsCompleted: 0, reviewsDone: 0 };
		const day2 = { date: '2026-01-02', xp: 1, minutes: 1, lessonsCompleted: 0, reviewsDone: 0 };
		file.payload.stats = [day1, day2];
		file.checksum = await sha256Hex(JSON.stringify(file.payload));

		const realPut = IDBObjectStore.prototype.put;
		const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
			this: IDBObjectStore,
			value: unknown,
			key?: IDBValidKey
		) {
			if (this.name === 'stats') {
				return this.add({ ...(value as Record<string, unknown>), date: '2026-01-01' });
			}
			return realPut.call(this, value, key);
		});
		try {
			await expect(importBackup(JSON.stringify(file))).rejects.toThrow(
				'Restore failed — your existing data is unchanged'
			);
		} finally {
			put.mockRestore();
		}
		expect((await progressRepo.getProgress('keep'))?.score).toBe(80);
		expect(await (await getDB()).count('reviewLog')).toBe(2);
	});

	it('rejects a card whose due date is not a real ISO datetime', async () => {
		await srsRepo.putCard(
			createSrsCard({ cardId: 'u:1', contentId: '1', cefrLevel: 'A1', skill: 'reading' })
		);
		const file = JSON.parse(await exportBackup());
		file.payload.srsCards[0].due = 'not-a-date';
		file.checksum = await sha256Hex(JSON.stringify(file.payload));
		await expect(importBackup(JSON.stringify(file))).rejects.toThrow(/invalid/i);
		expect(await srsRepo.getAllCards()).toHaveLength(1);
	});

	describe('export of data that could not be restored', () => {
		const EXPORT_REFUSED =
			'Backup could not be created because some saved data is not in the expected format. Your progress on this device is unchanged.';
		// The app's own type allows any number here; the backup schema caps score at 100.
		const outOfRange = {
			lessonId: 'bad',
			status: 'completed' as const,
			score: 150,
			attempts: 1,
			lastVisited: 1,
			cefrLevel: 'A1' as const
		};

		it('rejects with a clear error and the validation error as cause', async () => {
			await progressRepo.putProgress(outOfRange);
			const failure = await exportBackup().then(
				() => null,
				(err: unknown) => err
			);
			expect(failure).toBeInstanceOf(Error);
			expect((failure as Error).message).toBe(EXPORT_REFUSED);
			expect((failure as Error).cause).toBeInstanceOf(Error);
			expect(((failure as Error).cause as Error).message).toMatch(/invalid backup file/i);
		});

		it('leaves the database unchanged when it rejects', async () => {
			await progressRepo.putProgress(outOfRange);
			await progressRepo.putProgress({ ...outOfRange, lessonId: 'good', score: 90 });
			const before = await progressRepo.getAllProgress();
			await expect(exportBackup()).rejects.toThrow(EXPORT_REFUSED);
			expect(await progressRepo.getAllProgress()).toEqual(before);
		});
	});

	it('accepts a backup whose settings name a language this version does not know', async () => {
		await settingsRepo.saveSettings({ dailyGoalXp: 42 });
		const file = JSON.parse(await exportBackup());
		file.payload.settings.uiLanguage = 'ur';
		file.checksum = await sha256Hex(JSON.stringify(file.payload));
		const { payload } = await validateAndParseBackup(JSON.stringify(file));
		expect(payload.settings?.uiLanguage).toBe('en');
	});

	describe('review-log ids on restore', () => {
		const OVERFLOW_ID = 9007199254740992; // 2^53: past it the key generator can't advance
		const row = (cardId: string, ts: number, id?: number) => ({
			...(id === undefined ? {} : { id }),
			cardId,
			ts,
			grade: 3,
			state: 2,
			stability: 1,
			difficulty: 5,
			elapsedDays: 0,
			scheduledDays: 1
		});
		const fileWithLogs = async (reviewLog: unknown[]): Promise<string> => {
			const file = JSON.parse(await exportBackup());
			file.payload.reviewLog = reviewLog;
			file.checksum = await sha256Hex(JSON.stringify(file.payload));
			return JSON.stringify(file);
		};

		it('does not keep a crafted review-log id from the file', async () => {
			await importBackup(await fileWithLogs([row('u:1', 1, OVERFLOW_ID)]));
			const stored = await reviewLogRepo.getAllReviewLogs();
			expect(stored).toHaveLength(1);
			expect(stored[0].id).not.toBe(OVERFLOW_ID);
		});

		it('still saves a new review after restoring a crafted id', async () => {
			await importBackup(await fileWithLogs([row('u:1', 1, OVERFLOW_ID)]));
			await reviewLogRepo.appendReviewLog(row('u:2', 2));
			expect(await reviewLogRepo.countReviews()).toBe(2);
		});

		it('restores review rows in file order without losing other fields', async () => {
			const rows = [row('c', 30, 7), row('a', 10, 3), row('b', 20, 5)];
			await importBackup(await fileWithLogs(rows));
			const stored = await reviewLogRepo.getAllReviewLogs();
			const nonId = (r: { id?: number }): Record<string, unknown> =>
				Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'id'));
			expect(stored.map(nonId)).toEqual(rows.map(nonId));
		});

		it('does not mutate the payload it restores', async () => {
			const { payload } = await validateAndParseBackup(
				await fileWithLogs([row('u:1', 1, OVERFLOW_ID)])
			);
			await replaceAllData(payload);
			expect(payload.reviewLog[0].id).toBe(OVERFLOW_ID);
		});
	});

	it.each([
		['targetRetention out of (0,1)', { targetRetention: 5 }],
		['oversized fsrsWeights', { fsrsWeights: Array.from({ length: 500 }, () => 1) }]
	])('rejects scheduling settings that would break FSRS: %s', async (_name, patch) => {
		await settingsRepo.saveSettings({ dailyGoalXp: 42 });
		const file = JSON.parse(await exportBackup());
		file.payload.settings = { ...file.payload.settings, ...patch };
		file.checksum = await sha256Hex(JSON.stringify(file.payload));
		await expect(importBackup(JSON.stringify(file))).rejects.toThrow(/invalid/i);
		expect((await settingsRepo.getSettings()).dailyGoalXp).toBe(42);
	});
});

describe('untrusted file hardening', () => {
	async function seedProgress() {
		await progressRepo.putProgress({
			lessonId: 'keep-me',
			status: 'completed',
			score: 77,
			attempts: 1,
			lastVisited: 5,
			cefrLevel: 'A1'
		});
	}

	async function expectIdbUntouched() {
		expect((await progressRepo.getProgress('keep-me'))?.score).toBe(77);
	}

	/** A v3 file whose payload was edited and re-checksummed, so only the schema can stop it. */
	async function editedFile(edit: (payload: Record<string, unknown>) => void): Promise<string> {
		const file = JSON.parse(await exportBackup());
		edit(file.payload);
		file.checksum = await sha256Hex(JSON.stringify(file.payload));
		return JSON.stringify(file);
	}

	it('strips __proto__ and constructor keys instead of letting them reach the merge', async () => {
		await seedProgress();
		const json = await exportBackup();
		const poisoned = json
			.replace('"payload":{', '"payload":{"__proto__":{"polluted":true},"constructor":{"x":1},')
			.replace('{"schemaVersion"', '{"__proto__":{"polluted":true},"schemaVersion"');
		expect(poisoned).toContain('__proto__');

		await importBackup(poisoned);

		expect(({} as Record<string, unknown>).polluted).toBeUndefined();
		expect(Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted')).toBe(false);
		await expectIdbUntouched();
	});

	it('does not pollute Object.prototype while migrating a poisoned v2 file', async () => {
		const payload = {
			settings: null,
			progress: [],
			srsCards: [],
			reviewLog: [],
			streak: [],
			stats: [],
			skillProfile: []
		};
		const body = JSON.stringify(payload);
		const checksum = await sha256Hex(body);
		const poisoned = `{"schemaVersion":2,"exportedAt":"2026-01-01T00:00:00.000Z","checksum":"${checksum}","payload":${body.replace('{', '{"__proto__":{"polluted":true},')}}`;
		const { payload: migrated } = await validateAndParseBackup(poisoned);
		expect(migrated.progress).toEqual([]);
		expect(({} as Record<string, unknown>).polluted).toBeUndefined();
	});

	it.each([
		['null', null],
		['an array', []],
		['a string', 'oops']
	])(
		'rejects a v2 file whose payload is %s as backup_invalid and keeps the database',
		async (_n, bad) => {
			await seedProgress();
			const checksum = await sha256Hex(JSON.stringify(bad));
			const file = JSON.stringify({
				schemaVersion: 2,
				exportedAt: '2026-01-01T00:00:00.000Z',
				checksum,
				payload: bad
			});
			await expect(importBackup(file)).rejects.toMatchObject({
				name: 'DataFileError',
				code: 'backup_invalid'
			});
			await expectIdbUntouched();
		}
	);

	it('wraps a malformed legacy v1 file in a DataFileError', async () => {
		await seedProgress();
		const file = JSON.stringify({ version: 1, settings: 5, progress: 'nope' });
		await expect(importBackup(file)).rejects.toMatchObject({
			name: 'DataFileError',
			code: 'backup_invalid'
		});
		await expectIdbUntouched();
	});

	it.each([
		[
			'ttsVoice over 256 characters',
			(p: Record<string, unknown>) => patchSettings(p, { ttsVoice: 'v'.repeat(257) })
		],
		[
			'confidenceSnapshots over 100',
			(p: Record<string, unknown>) =>
				patchSettings(p, {
					confidenceSnapshots: Array.from({ length: 101 }, (_, i) => ({
						unitId: 'u',
						index: i,
						choice: 'ok'
					}))
				})
		],
		[
			'skillProfile over 10',
			(p: Record<string, unknown>) => {
				p.skillProfile = Array.from({ length: 11 }, () => ({
					skill: 'reading',
					estimatedLevel: 'A1',
					updatedAt: 1
				}));
			}
		],
		[
			'a lessonId over 128 characters',
			(p: Record<string, unknown>) => {
				p.progress = [
					{
						lessonId: 'l'.repeat(129),
						status: 'available',
						score: 0,
						attempts: 0,
						lastVisited: 0,
						cefrLevel: 'A1'
					}
				];
			}
		]
	])('refuses %s before any database write', async (_name, edit) => {
		await settingsRepo.saveSettings({ dailyGoalXp: 42 });
		await seedProgress();
		const json = await editedFile(edit);
		await expect(importBackup(json)).rejects.toMatchObject({
			name: 'DataFileError',
			code: 'backup_invalid'
		});
		await expectIdbUntouched();
		expect((await settingsRepo.getSettings()).dailyGoalXp).toBe(42);
	});

	function patchSettings(payload: Record<string, unknown>, patch: Record<string, unknown>) {
		payload.settings = { ...(payload.settings as Record<string, unknown>), ...patch };
	}

	it('syncs localStorage boot mirrors after a successful restore and leaves them untouched on refusal', async () => {
		const data = new Map<string, string>([
			[THEME_STORAGE_KEY, 'light'],
			[ONBOARDED_HINT_KEY, '1'],
			[PARAGLIDE_LOCALE_KEY, 'en']
		]);
		vi.stubGlobal('localStorage', {
			getItem: vi.fn((k: string) => data.get(k) ?? null),
			setItem: vi.fn((k: string, v: string) => data.set(k, v)),
			removeItem: vi.fn((k: string) => data.delete(k))
		});
		try {
			await settingsRepo.saveSettings({ theme: 'dark', onboarded: false, uiLanguage: 'ta' });
			const validJson = await exportBackup();

			await expect(importBackup('{bad json')).rejects.toMatchObject({ code: 'backup_not_json' });
			expect(data.get(THEME_STORAGE_KEY)).toBe('light');
			expect(data.get(ONBOARDED_HINT_KEY)).toBe('1');
			expect(data.get(PARAGLIDE_LOCALE_KEY)).toBe('en');

			await resetDatabase();
			await importBackup(validJson);
			expect(data.get(THEME_STORAGE_KEY)).toBe('dark');
			expect(data.has(ONBOARDED_HINT_KEY)).toBe(false);
			expect(data.get(PARAGLIDE_LOCALE_KEY)).toBe('ta');
		} finally {
			vi.unstubAllGlobals();
		}
	});
});
