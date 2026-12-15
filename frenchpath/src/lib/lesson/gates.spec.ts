import { describe, it, expect } from 'vitest';
import {
	CHECKPOINT_GATES,
	assessmentIdForGate,
	availableGates,
	computeUnitStatesWithGates,
	delfUnlocked,
	delfB1Unlocked,
	delfB2Unlocked,
	dalfC1Unlocked,
	buildLockReasonMap,
	lockReasonForUnit,
	gateLockReason,
	isExamSlugUnlocked,
	examRequiredLevel,
	pickCurrentUnitId
} from './gates';
import type { UnitSummary } from '../content/schema';
import type { ProgressRecord } from '../db/schema';

const summaries: UnitSummary[] = Array.from({ length: 10 }, (_, i) => ({
	id: `a1-unit-${String(i + 1).padStart(2, '0')}`,
	cefrLevel: 'A1' as const,
	order: i + 1,
	title: `Unit ${i + 1}`,
	objective: 'o'
}));

function completed(...ids: string[]): Record<string, ProgressRecord> {
	return Object.fromEntries(
		ids.map((id) => [
			id,
			{
				lessonId: id,
				status: 'completed' as const,
				score: 100,
				attempts: 1,
				lastVisited: 0,
				cefrLevel: 'A1' as const
			}
		])
	);
}

describe('checkpoint gates', () => {
	it('maps gate ids to assessment ids', () => {
		expect(assessmentIdForGate('g1')).toBe('checkpoint:g1');
		expect(assessmentIdForGate('mA1')).toBe('milestone:A1');
	});

	it('blocks unit 4 until checkpoint g1 passed', () => {
		const progress = completed('a1-unit-01', 'a1-unit-02', 'a1-unit-03');
		const states = computeUnitStatesWithGates(summaries, progress, new Set());
		expect(states.get('a1-unit-04')).toBe('locked');
	});

	it('unlocks unit 4 after g1 passed', () => {
		const progress = completed('a1-unit-01', 'a1-unit-02', 'a1-unit-03');
		const passed = new Set(['checkpoint:g1']);
		const states = computeUnitStatesWithGates(summaries, progress, passed);
		expect(states.get('a1-unit-04')).toBe('available');
	});

	it('lists available gates when prereq units complete', () => {
		const progress = completed('a1-unit-01', 'a1-unit-02', 'a1-unit-03');
		const gates = availableGates(progress, new Set());
		expect(gates.some((g) => g.id === 'g1')).toBe(true);
	});

	it('requires A2 milestone for DELF unlock', () => {
		expect(delfUnlocked(new Set())).toBe(false);
		expect(delfUnlocked(new Set(['milestone:A2']))).toBe(true);
	});

	it('explains lock reason after checkpoint', () => {
		const progress = completed('a1-unit-01', 'a1-unit-02', 'a1-unit-03');
		const reason = lockReasonForUnit('a1-unit-04', summaries, progress, new Set());
		expect(reason).toMatch(/Checkpoint 1/);
	});

	it('defines gates every 3 A1 units plus milestones', () => {
		const checkpointIds = CHECKPOINT_GATES.filter((g) => g.kind === 'checkpoint').map((g) => g.id);
		expect(checkpointIds).toContain('g1');
		expect(checkpointIds).toContain('g3');
		expect(CHECKPOINT_GATES.some((g) => g.id === 'mA1')).toBe(true);
	});

	it('surfaces the A2 milestone (not the already-passed checkpoint) as the lock reason', () => {
		// g16 and mA2 share afterUnitId 'a2-unit-12'. Once g16 is passed but the A2
		// milestone is not, the next unit must still explain *why* it is locked.
		const a2Summaries: UnitSummary[] = [
			...Array.from({ length: 12 }, (_, i) => ({
				id: `a2-unit-${String(i + 1).padStart(2, '0')}`,
				cefrLevel: 'A2' as const,
				order: i + 1,
				title: `A2 Unit ${i + 1}`,
				objective: 'o'
			})),
			{ id: 'b1-unit-01', cefrLevel: 'B1' as const, order: 1, title: 'B1 Unit 1', objective: 'o' }
		];
		const progress = completed(...a2Summaries.slice(0, 12).map((u) => u.id));
		const passed = new Set(['checkpoint:g4', 'checkpoint:g5', 'checkpoint:g6', 'checkpoint:g16']);
		const reason = lockReasonForUnit('b1-unit-01', a2Summaries, progress, passed);
		expect(reason).toMatch(/A2 Milestone/);
	});

	it('gates A1 units 10–12 behind checkpoint g15 before the A1 milestone', () => {
		// g15 (units 10–12) and mA1 both sit after a1-unit-12, g15 first in array.
		const a1Summaries: UnitSummary[] = [
			...Array.from({ length: 12 }, (_, i) => ({
				id: `a1-unit-${String(i + 1).padStart(2, '0')}`,
				cefrLevel: 'A1' as const,
				order: i + 1,
				title: `A1 Unit ${i + 1}`,
				objective: 'o'
			})),
			{ id: 'a2-unit-01', cefrLevel: 'A2' as const, order: 1, title: 'A2 Unit 1', objective: 'o' }
		];
		const progress = completed(...a1Summaries.slice(0, 12).map((u) => u.id));
		const priorA1 = ['checkpoint:g1', 'checkpoint:g2', 'checkpoint:g3'];
		// Earlier A1 checkpoints passed: the first pending gate after unit-12 is g15 (A1 Checkpoint 4).
		expect(lockReasonForUnit('a2-unit-01', a1Summaries, progress, new Set(priorA1))).toMatch(
			/A1 Checkpoint 4/
		);
		// g15 passed but not the milestone: now the A1 milestone is the blocker.
		const reason = lockReasonForUnit(
			'a2-unit-01',
			a1Summaries,
			progress,
			new Set([...priorA1, 'checkpoint:g15'])
		);
		expect(reason).toMatch(/A1 Milestone/);
	});

	it('buildLockReasonMap matches lockReasonForUnit for each unit', () => {
		const progress = completed('a1-unit-01', 'a1-unit-02', 'a1-unit-03');
		const passed = new Set<string>();
		const map = buildLockReasonMap(summaries, progress, passed);
		for (const unit of summaries) {
			expect(map.get(unit.id)).toBe(lockReasonForUnit(unit.id, summaries, progress, passed));
		}
	});

	it('requires B1 milestone for DELF B1 mock unlock', () => {
		expect(delfB1Unlocked(new Set())).toBe(false);
		expect(delfB1Unlocked(new Set(['milestone:B1']))).toBe(true);
		expect(delfB2Unlocked(new Set(['milestone:B1']))).toBe(false);
		expect(delfB2Unlocked(new Set(['milestone:B2']))).toBe(true);
		expect(dalfC1Unlocked(new Set(['milestone:C1']))).toBe(true);
		expect(dalfC1Unlocked(new Set(['milestone:B2']))).toBe(false);
	});

	it('gateLockReason blocks direct URL access when prerequisite units or prior gates are unmet', () => {
		expect(gateLockReason('g1', summaries, {}, new Set())).toBe('Complete Unit 1 first.');
		expect(gateLockReason('g1', summaries, completed('a1-unit-01', 'a1-unit-02'), new Set())).toBe(
			'Complete Unit 3 first.'
		);
		expect(
			gateLockReason(
				'g1',
				summaries,
				completed('a1-unit-01', 'a1-unit-02', 'a1-unit-03'),
				new Set()
			)
		).toBeNull();

		// Completing units 4-6 without passing checkpoint g1 still locks g2.
		const u1to6 = completed(
			'a1-unit-01',
			'a1-unit-02',
			'a1-unit-03',
			'a1-unit-04',
			'a1-unit-05',
			'a1-unit-06'
		);
		expect(gateLockReason('g2', summaries, u1to6, new Set())).toMatch(/Pass A1 Checkpoint 1/);
		expect(gateLockReason('g2', summaries, u1to6, new Set(['checkpoint:g1']))).toBeNull();

		// Already-passed gates stay accessible for replay.
		expect(gateLockReason('g1', summaries, {}, new Set(['checkpoint:g1']))).toBeNull();
		// Unknown gate ids return null so the route renders its unknown-checkpoint error.
		expect(gateLockReason('does-not-exist', summaries, {}, new Set())).toBeNull();
	});

	it('isExamSlugUnlocked and examRequiredLevel gate every mock exam slug', () => {
		expect(isExamSlugUnlocked('delf-a2', new Set())).toBe(false);
		expect(isExamSlugUnlocked('delf-a2', new Set(['milestone:A2']))).toBe(true);
		expect(isExamSlugUnlocked('delf-b1', new Set(['milestone:A2']))).toBe(false);
		expect(isExamSlugUnlocked('delf-b1', new Set(['milestone:B1']))).toBe(true);
		expect(isExamSlugUnlocked('delf-b2', new Set(['milestone:B2']))).toBe(true);
		expect(isExamSlugUnlocked('dalf-c1', new Set(['milestone:C1']))).toBe(true);
		expect(isExamSlugUnlocked('unknown-exam', new Set(['milestone:C1']))).toBe(false);

		expect(examRequiredLevel('delf-a2')).toBe('A2');
		expect(examRequiredLevel('delf-b1')).toBe('B1');
		expect(examRequiredLevel('delf-b2')).toBe('B2');
		expect(examRequiredLevel('dalf-c1')).toBe('C1');
	});

	it('blocks later units when gapped progress skips an earlier unit or leaves an earlier gate unpassed', () => {
		// Gapped backup: unit 3 marked completed without unit 1, and g1 unpassed.
		const gapped = completed('a1-unit-03');
		const states = computeUnitStatesWithGates(summaries, gapped, new Set());
		expect(states.get('a1-unit-04')).toBe('locked');
		expect(lockReasonForUnit('a1-unit-04', summaries, gapped, new Set())).toBe(
			'Complete Unit 1 first.'
		);

		// Units 1..6 completed while g1 (after unit 3) is still unpassed (>2 units earlier for unit 7).
		const u1to6 = completed(
			'a1-unit-01',
			'a1-unit-02',
			'a1-unit-03',
			'a1-unit-04',
			'a1-unit-05',
			'a1-unit-06'
		);
		const statesWithG1Unpassed = computeUnitStatesWithGates(summaries, u1to6, new Set());
		expect(statesWithG1Unpassed.get('a1-unit-07')).toBe('locked');
		expect(lockReasonForUnit('a1-unit-07', summaries, u1to6, new Set())).toMatch(
			/Pass A1 Checkpoint 1/
		);
	});

	it('placedLevel unlocks bands strictly below it without fake progress and sequences from placedLevel', () => {
		const multiBand: UnitSummary[] = [
			...summaries,
			{ id: 'a2-unit-01', cefrLevel: 'A2', order: 1, title: 'A2 Unit 1', objective: 'o' },
			{ id: 'a2-unit-02', cefrLevel: 'A2', order: 2, title: 'A2 Unit 2', objective: 'o' },
			{ id: 'b1-unit-01', cefrLevel: 'B1', order: 1, title: 'B1 Unit 1', objective: 'o' },
			{ id: 'b1-unit-02', cefrLevel: 'B1', order: 2, title: 'B1 Unit 2', objective: 'o' }
		];

		const states = computeUnitStatesWithGates(multiBand, {}, new Set(), 'B1');
		// All A1 and A2 units stay available for optional brush-up, never fake-completed.
		expect(states.get('a1-unit-01')).toBe('available');
		expect(states.get('a2-unit-01')).toBe('available');
		expect(states.get('a2-unit-02')).toBe('available');
		// First B1 unit opens; second B1 unit stays locked until b1-unit-01 finishes.
		expect(states.get('b1-unit-01')).toBe('available');
		expect(states.get('b1-unit-02')).toBe('locked');
		expect(lockReasonForUnit('b1-unit-01', multiBand, {}, new Set(), 'B1')).toBeNull();
		expect(lockReasonForUnit('b1-unit-02', multiBand, {}, new Set(), 'B1')).toBe(
			'Complete B1 Unit 1 first.'
		);
		expect(pickCurrentUnitId(multiBand, states, 'B1')).toBe('b1-unit-01');
		// Lower gates do not nag in availableGates and are directly reachable.
		expect(availableGates({}, new Set(), 'B1')).toEqual([]);
		expect(gateLockReason('g1', multiBand, {}, new Set(), 'B1')).toBeNull();
		// DELF A2 (A2 < B1) unlocks; DELF B1 still requires passing B1.
		expect(isExamSlugUnlocked('delf-a2', new Set(), 'B1')).toBe(true);
		expect(isExamSlugUnlocked('delf-b1', new Set(), 'B1')).toBe(false);
	});
});
