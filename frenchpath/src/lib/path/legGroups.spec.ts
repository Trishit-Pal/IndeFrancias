import { describe, expect, it } from 'vitest';
import type { UnitSummary } from '../content/schema';
import type { LessonStatus } from '../db/schema';
import { buildUnitLegGroups } from './legGroups';

function a1(count: number): UnitSummary[] {
	return Array.from({ length: count }, (_, i) => ({
		id: `a1-unit-${String(i + 1).padStart(2, '0')}`,
		cefrLevel: 'A1' as const,
		order: i + 1,
		title: `Unit ${i + 1}`,
		objective: 'o'
	}));
}

function states(entries: Record<string, LessonStatus>): Map<string, LessonStatus> {
	return new Map(Object.entries(entries));
}

describe('buildUnitLegGroups', () => {
	it('splits A1 into its four checkpoint legs', () => {
		const groups = buildUnitLegGroups(a1(12), new Map(), new Map());
		expect(groups.map((g) => [g.fromOrder, g.toOrder])).toEqual([
			[1, 3],
			[4, 6],
			[7, 9],
			[10, 12]
		]);
	});

	it('opens the playable leg and collapses fully locked ones', () => {
		const s = states({ 'a1-unit-01': 'completed', 'a1-unit-02': 'available' });
		const groups = buildUnitLegGroups(a1(6), s, new Map());
		expect(groups[0]!.openByDefault).toBe(true);
		expect(groups[0]!.completedCount).toBe(1);
		expect(groups[1]!.openByDefault).toBe(false);
	});

	it('gives a fully locked leg one shared reason', () => {
		const reasons = new Map([['a1-unit-04', 'Pass Checkpoint 1 (A1 Units 1–3) to unlock.']]);
		const groups = buildUnitLegGroups(a1(6), new Map(), reasons);
		expect(groups[1]!.lockReason).toMatch(/Checkpoint 1/);
		expect(groups[0]!.lockReason).toBeNull();
	});

	it('keeps the first leg open so a locked city preview is never empty', () => {
		const groups = buildUnitLegGroups(a1(6), new Map(), new Map());
		expect(groups[0]!.openByDefault).toBe(true);
		expect(groups[1]!.openByDefault).toBe(false);
	});

	it('puts units outside any checkpoint in a trailing leg', () => {
		const b1 = Array.from({ length: 12 }, (_, i) => ({
			id: `b1-unit-${String(i + 1).padStart(2, '0')}`,
			cefrLevel: 'B1' as const,
			order: i + 1,
			title: `B1 ${i + 1}`,
			objective: 'o'
		}));
		const groups = buildUnitLegGroups(b1, new Map(), new Map());
		expect(groups.map((g) => [g.fromOrder, g.toOrder])).toEqual([
			[1, 3],
			[4, 6],
			[7, 9],
			[10, 12]
		]);
	});

	it('returns no legs for no units', () => {
		expect(buildUnitLegGroups([], new Map(), new Map())).toEqual([]);
	});
});
