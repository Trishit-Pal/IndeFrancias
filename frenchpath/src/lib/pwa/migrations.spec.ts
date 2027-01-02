// src/lib/pwa/migrations.spec.ts
import { describe, it, expect } from 'vitest';
import { migrateBackup } from './migrations';
import { backupFileSchema } from './backupSchema';

const legacyV1 = {
	version: 1,
	exportedAt: '2026-01-01T00:00:00.000Z',
	settings: null,
	progress: [],
	srsCards: [],
	reviewLog: [],
	streak: [],
	stats: [],
	skillProfile: []
};

describe('migrateBackup', () => {
	it('wraps a legacy v1 flat backup into a valid v2 file', async () => {
		const migrated = await migrateBackup(legacyV1);
		expect(backupFileSchema.safeParse(migrated).success).toBe(true);
	});

	it('passes a v4 file through unchanged', async () => {
		const v4 = { schemaVersion: 4, exportedAt: 'now', checksum: 'x', payload: {} };
		expect(await migrateBackup(v4)).toBe(v4);
	});

	it('upgrades v2 through v3 to v4 with assessments, mistakes, and practiceProgress arrays', async () => {
		const payload = {
			settings: null,
			progress: [],
			srsCards: [],
			reviewLog: [],
			streak: [],
			stats: [],
			skillProfile: []
		};
		const v2 = { schemaVersion: 2, exportedAt: 'now', checksum: 'old', payload };
		const migrated = (await migrateBackup(v2)) as {
			schemaVersion: number;
			payload: { assessments: unknown[]; mistakes: unknown[]; practiceProgress: unknown[] };
		};
		expect(migrated.schemaVersion).toBe(4);
		expect(migrated.payload.assessments).toEqual([]);
		expect(migrated.payload.mistakes).toEqual([]);
		expect(migrated.payload.practiceProgress).toEqual([]);
	});

	it('upgrades v3 to v4 preserving assessments and stripping injected keys', async () => {
		const assessment = {
			assessmentId: 'checkpoint:g1',
			kind: 'unit_checkpoint',
			refId: 'g1',
			score: 90,
			xpAwarded: 60,
			completedAt: 100
		};
		const v3 = {
			schemaVersion: 3,
			exportedAt: 'now',
			checksum: 'old',
			payload: {
				settings: null,
				progress: [],
				srsCards: [],
				reviewLog: [],
				streak: [],
				stats: [],
				skillProfile: [],
				assessments: [assessment],
				injected: true,
				mistakes: [{ untrusted: true }]
			}
		};
		const migrated = (await migrateBackup(v3)) as {
			schemaVersion: number;
			payload: Record<string, unknown>;
		};
		expect(migrated.schemaVersion).toBe(4);
		expect(migrated.payload.assessments).toEqual([assessment]);
		expect(migrated.payload.mistakes).toEqual([]);
		expect(migrated.payload.practiceProgress).toEqual([]);
		expect(migrated.payload.injected).toBeUndefined();
		expect(backupFileSchema.safeParse(migrated).success).toBe(true);
	});

	it('throws a version error for an unknown version', async () => {
		await expect(migrateBackup({ version: 999 })).rejects.toThrow(/version/i);
	});
});

describe('migrateBackup hardening', () => {
	const stores = {
		settings: null,
		progress: [],
		srsCards: [],
		reviewLog: [],
		streak: [],
		stats: [],
		skillProfile: []
	};

	it.each([
		['null', null],
		['an array', []],
		['a number', 7]
	])('refuses a v2 or v3 payload that is %s with a DataFileError', async (_n, payload) => {
		await expect(
			migrateBackup({ schemaVersion: 2, exportedAt: 'now', checksum: 'c', payload })
		).rejects.toMatchObject({ name: 'DataFileError', code: 'backup_invalid' });
		await expect(
			migrateBackup({ schemaVersion: 3, exportedAt: 'now', checksum: 'c', payload })
		).rejects.toMatchObject({ name: 'DataFileError', code: 'backup_invalid' });
	});

	it('carries only the known stores forward from a v2 payload', async () => {
		const migrated = (await migrateBackup({
			schemaVersion: 2,
			exportedAt: 'now',
			checksum: 'c',
			payload: { ...stores, injected: { evil: true }, assessments: [{ not: 'trusted' }] }
		})) as { payload: Record<string, unknown> };
		expect(Object.keys(migrated.payload).sort()).toEqual(
			[...Object.keys(stores), 'assessments', 'mistakes', 'practiceProgress'].sort()
		);
		expect(migrated.payload.assessments).toEqual([]);
		expect(migrated.payload.mistakes).toEqual([]);
		expect(migrated.payload.practiceProgress).toEqual([]);
		expect(migrated.payload.injected).toBeUndefined();
	});
});
