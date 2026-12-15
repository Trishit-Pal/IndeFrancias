import type { CefrLevel, LessonStatus, ProgressRecord } from '$lib/db/schema';
import type { UnitSummary } from '$lib/content/schema';

const LEVEL_ORDER: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1'];

function sortUnits(summaries: readonly UnitSummary[]): UnitSummary[] {
	return [...summaries].sort((a, b) =>
		a.cefrLevel === b.cefrLevel
			? a.order - b.order
			: LEVEL_ORDER.indexOf(a.cefrLevel) - LEVEL_ORDER.indexOf(b.cefrLevel)
	);
}

export type GateKind = 'checkpoint' | 'milestone';

export interface GateDefinition {
	id: string;
	kind: GateKind;
	cefrLevel: CefrLevel;
	/** 1-based checkpoint number within its CEFR level (undefined for milestones). */
	bandOrder?: number;
	/** Human-readable unit span within its CEFR level, e.g. '1–3'. */
	unitRange?: string;
	/** Unit id after which this gate appears (blocks units after this until passed). */
	afterUnitId: string;
	/** Unit ids whose exercises feed the checkpoint pool. */
	unitIds: string[];
	label: string;
}

export type LockReasonDescriptor =
	| { kind: 'complete_unit'; unitId: string; unitTitle: string }
	| { kind: 'pass_gate'; gate: GateDefinition };

const A1_UNITS = Array.from({ length: 12 }, (_, i) => `a1-unit-${String(i + 1).padStart(2, '0')}`);
const A2_UNITS = Array.from({ length: 12 }, (_, i) => `a2-unit-${String(i + 1).padStart(2, '0')}`);
const B1_UNITS = Array.from({ length: 12 }, (_, i) => `b1-unit-${String(i + 1).padStart(2, '0')}`);
const B2_UNITS = Array.from({ length: 12 }, (_, i) => `b2-unit-${String(i + 1).padStart(2, '0')}`);
const C1_UNITS = Array.from({ length: 10 }, (_, i) => `c1-unit-${String(i + 1).padStart(2, '0')}`);

export const CHECKPOINT_GATES: GateDefinition[] = [
	{
		id: 'g1',
		kind: 'checkpoint',
		cefrLevel: 'A1',
		bandOrder: 1,
		unitRange: '1–3',
		afterUnitId: 'a1-unit-03',
		unitIds: ['a1-unit-01', 'a1-unit-02', 'a1-unit-03'],
		label: 'A1 Checkpoint 1 (Units 1–3)'
	},
	{
		id: 'g2',
		kind: 'checkpoint',
		cefrLevel: 'A1',
		bandOrder: 2,
		unitRange: '4–6',
		afterUnitId: 'a1-unit-06',
		unitIds: ['a1-unit-04', 'a1-unit-05', 'a1-unit-06'],
		label: 'A1 Checkpoint 2 (Units 4–6)'
	},
	{
		id: 'g3',
		kind: 'checkpoint',
		cefrLevel: 'A1',
		bandOrder: 3,
		unitRange: '7–9',
		afterUnitId: 'a1-unit-09',
		unitIds: ['a1-unit-07', 'a1-unit-08', 'a1-unit-09'],
		label: 'A1 Checkpoint 3 (Units 7–9)'
	},
	{
		id: 'g15',
		kind: 'checkpoint',
		cefrLevel: 'A1',
		bandOrder: 4,
		unitRange: '10–12',
		afterUnitId: 'a1-unit-12',
		unitIds: ['a1-unit-10', 'a1-unit-11', 'a1-unit-12'],
		label: 'A1 Checkpoint 4 (Units 10–12)'
	},
	{
		id: 'mA1',
		kind: 'milestone',
		cefrLevel: 'A1',
		afterUnitId: 'a1-unit-12',
		unitIds: [...A1_UNITS],
		label: 'A1 Milestone'
	},
	{
		id: 'g4',
		kind: 'checkpoint',
		cefrLevel: 'A2',
		bandOrder: 1,
		unitRange: '1–3',
		afterUnitId: 'a2-unit-03',
		unitIds: ['a2-unit-01', 'a2-unit-02', 'a2-unit-03'],
		label: 'A2 Checkpoint 1 (Units 1–3)'
	},
	{
		id: 'g5',
		kind: 'checkpoint',
		cefrLevel: 'A2',
		bandOrder: 2,
		unitRange: '4–6',
		afterUnitId: 'a2-unit-06',
		unitIds: ['a2-unit-04', 'a2-unit-05', 'a2-unit-06'],
		label: 'A2 Checkpoint 2 (Units 4–6)'
	},
	{
		id: 'g6',
		kind: 'checkpoint',
		cefrLevel: 'A2',
		bandOrder: 3,
		unitRange: '7–9',
		afterUnitId: 'a2-unit-09',
		unitIds: ['a2-unit-07', 'a2-unit-08', 'a2-unit-09'],
		label: 'A2 Checkpoint 3 (Units 7–9)'
	},
	{
		id: 'g16',
		kind: 'checkpoint',
		cefrLevel: 'A2',
		bandOrder: 4,
		unitRange: '10–12',
		afterUnitId: 'a2-unit-12',
		unitIds: ['a2-unit-10', 'a2-unit-11', 'a2-unit-12'],
		label: 'A2 Checkpoint 4 (Units 10–12)'
	},
	{
		id: 'mA2',
		kind: 'milestone',
		cefrLevel: 'A2',
		afterUnitId: 'a2-unit-12',
		unitIds: [...A2_UNITS],
		label: 'A2 Milestone'
	},
	{
		id: 'g7',
		kind: 'checkpoint',
		cefrLevel: 'B1',
		bandOrder: 1,
		unitRange: '1–3',
		afterUnitId: 'b1-unit-03',
		unitIds: ['b1-unit-01', 'b1-unit-02', 'b1-unit-03'],
		label: 'B1 Checkpoint 1 (Units 1–3)'
	},
	{
		id: 'g8',
		kind: 'checkpoint',
		cefrLevel: 'B1',
		bandOrder: 2,
		unitRange: '4–6',
		afterUnitId: 'b1-unit-06',
		unitIds: ['b1-unit-04', 'b1-unit-05', 'b1-unit-06'],
		label: 'B1 Checkpoint 2 (Units 4–6)'
	},
	{
		id: 'g9',
		kind: 'checkpoint',
		cefrLevel: 'B1',
		bandOrder: 3,
		unitRange: '7–9',
		afterUnitId: 'b1-unit-09',
		unitIds: ['b1-unit-07', 'b1-unit-08', 'b1-unit-09'],
		label: 'B1 Checkpoint 3 (Units 7–9)'
	},
	{
		id: 'mB1',
		kind: 'milestone',
		cefrLevel: 'B1',
		afterUnitId: 'b1-unit-12',
		unitIds: [...B1_UNITS],
		label: 'B1 Milestone'
	},
	{
		id: 'g10',
		kind: 'checkpoint',
		cefrLevel: 'B2',
		bandOrder: 1,
		unitRange: '1–3',
		afterUnitId: 'b2-unit-03',
		unitIds: ['b2-unit-01', 'b2-unit-02', 'b2-unit-03'],
		label: 'B2 Checkpoint 1 (Units 1–3)'
	},
	{
		id: 'g11',
		kind: 'checkpoint',
		cefrLevel: 'B2',
		bandOrder: 2,
		unitRange: '4–6',
		afterUnitId: 'b2-unit-06',
		unitIds: ['b2-unit-04', 'b2-unit-05', 'b2-unit-06'],
		label: 'B2 Checkpoint 2 (Units 4–6)'
	},
	{
		id: 'g12',
		kind: 'checkpoint',
		cefrLevel: 'B2',
		bandOrder: 3,
		unitRange: '7–9',
		afterUnitId: 'b2-unit-09',
		unitIds: ['b2-unit-07', 'b2-unit-08', 'b2-unit-09'],
		label: 'B2 Checkpoint 3 (Units 7–9)'
	},
	{
		id: 'mB2',
		kind: 'milestone',
		cefrLevel: 'B2',
		afterUnitId: 'b2-unit-12',
		unitIds: [...B2_UNITS],
		label: 'B2 Milestone'
	},
	{
		id: 'g13',
		kind: 'checkpoint',
		cefrLevel: 'C1',
		bandOrder: 1,
		unitRange: '1–3',
		afterUnitId: 'c1-unit-03',
		unitIds: ['c1-unit-01', 'c1-unit-02', 'c1-unit-03'],
		label: 'C1 Checkpoint 1 (Units 1–3)'
	},
	{
		id: 'g14',
		kind: 'checkpoint',
		cefrLevel: 'C1',
		bandOrder: 2,
		unitRange: '4–6',
		afterUnitId: 'c1-unit-06',
		unitIds: ['c1-unit-04', 'c1-unit-05', 'c1-unit-06'],
		label: 'C1 Checkpoint 2 (Units 4–6)'
	},
	{
		id: 'mC1',
		kind: 'milestone',
		cefrLevel: 'C1',
		afterUnitId: 'c1-unit-10',
		unitIds: [...C1_UNITS],
		label: 'C1 Milestone'
	}
];

export function assessmentIdForGate(gateId: string): string {
	return gateId.startsWith('m') ? `milestone:${gateId.slice(1)}` : `checkpoint:${gateId}`;
}

export function gateForAssessmentId(assessmentId: string): GateDefinition | undefined {
	if (assessmentId.startsWith('checkpoint:')) {
		const id = assessmentId.replace('checkpoint:', '');
		return CHECKPOINT_GATES.find((g) => g.id === id);
	}
	if (assessmentId.startsWith('milestone:')) {
		const id = assessmentId.replace('milestone:', '');
		return CHECKPOINT_GATES.find((g) => g.id === `m${id}`);
	}
	return undefined;
}

function unitCompleted(unitId: string, progressById: Record<string, ProgressRecord>): boolean {
	return progressById[unitId]?.status === 'completed';
}

function gatePassed(gateId: string, passedAssessmentIds: Set<string>): boolean {
	return passedAssessmentIds.has(assessmentIdForGate(gateId));
}

/** First gate blocking progression after completing `afterUnitId`, if any.
 * Multiple gates can share the same afterUnitId (e.g. checkpoint then milestone);
 * returns the first unpassed one so they are surfaced in array-order. */
export function pendingGateAfterUnit(
	unitId: string,
	passedAssessmentIds: Set<string>
): GateDefinition | undefined {
	const gates = CHECKPOINT_GATES.filter((g) => g.afterUnitId === unitId);
	if (!gates.length) return undefined;
	return gates.find((g) => !gatePassed(g.id, passedAssessmentIds));
}

const CEFR_RANK: Record<CefrLevel, number> = { A1: 0, A2: 1, B1: 2, B2: 3, C1: 4 };

export function cefrRank(level: CefrLevel): number {
	return CEFR_RANK[level];
}

/** True when a band sits strictly below the learner's placement level. */
export function isBandUnlockedByPlacement(level: CefrLevel, placedLevel?: CefrLevel): boolean {
	if (!placedLevel) return false;
	return CEFR_RANK[level] < CEFR_RANK[placedLevel];
}

/** Picks the primary next available unit, preferring bands at or above `placedLevel`. */
export function pickCurrentUnitId(
	summaries: readonly UnitSummary[],
	states: ReadonlyMap<string, LessonStatus>,
	placedLevel?: CefrLevel,
	excludeUnitId?: string
): string | null {
	const sorted = sortUnits(summaries);
	const minRank = placedLevel ? CEFR_RANK[placedLevel] : 0;
	const primary = sorted.find(
		(u) =>
			u.id !== excludeUnitId &&
			CEFR_RANK[u.cefrLevel] >= minRank &&
			(states.get(u.id) ?? 'locked') === 'available'
	);
	if (primary) return primary.id;
	return (
		sorted.find((u) => u.id !== excludeUnitId && (states.get(u.id) ?? 'locked') === 'available')
			?.id ?? null
	);
}

/** All gates that are unlocked (prereq units done) but not yet passed. */
export function availableGates(
	progressById: Record<string, ProgressRecord>,
	passedAssessmentIds: Set<string>,
	placedLevel?: CefrLevel
): GateDefinition[] {
	return CHECKPOINT_GATES.filter((g) => {
		if (gatePassed(g.id, passedAssessmentIds)) return false;
		if (isBandUnlockedByPlacement(g.cefrLevel, placedLevel)) return false;
		return g.unitIds.every((id) => unitCompleted(id, progressById));
	});
}

export function computeUnitStatesWithGates(
	summaries: readonly UnitSummary[],
	progressById: Record<string, ProgressRecord>,
	passedAssessmentIds: Set<string>,
	placedLevel?: CefrLevel
): Map<string, LessonStatus> {
	const states = new Map<string, LessonStatus>();
	const sorted = sortUnits(summaries);
	const indexById = new Map(sorted.map((u, idx) => [u.id, idx] as const));
	let allPriorCompleted = true;

	for (let i = 0; i < sorted.length; i++) {
		const unit = sorted[i]!;
		if (unitCompleted(unit.id, progressById)) {
			states.set(unit.id, 'completed');
			continue;
		}

		// Bands strictly below `placedLevel` stay open for optional brush-up and never block later bands.
		if (isBandUnlockedByPlacement(unit.cefrLevel, placedLevel)) {
			states.set(unit.id, 'available');
			continue;
		}

		if (!allPriorCompleted) {
			states.set(unit.id, 'locked');
			continue;
		}

		// Any unpassed gate whose afterUnitId precedes unit `i` blocks progression,
		// unless that gate sits strictly below the learner's placement band.
		const blockingGate = CHECKPOINT_GATES.find((g) => {
			if (gatePassed(g.id, passedAssessmentIds)) return false;
			if (isBandUnlockedByPlacement(g.cefrLevel, placedLevel)) return false;
			const afterIdx = indexById.get(g.afterUnitId);
			return afterIdx !== undefined && afterIdx < i;
		});
		if (blockingGate) {
			states.set(unit.id, 'locked');
		} else {
			states.set(unit.id, 'available');
		}
		allPriorCompleted = false;
	}

	return states;
}

export function buildLockReasonDescriptorMap(
	summaries: readonly UnitSummary[],
	progressById: Record<string, ProgressRecord>,
	passedAssessmentIds: Set<string>,
	placedLevel?: CefrLevel
): Map<string, LockReasonDescriptor | null> {
	const map = new Map<string, LockReasonDescriptor | null>();
	const sorted = sortUnits(summaries);
	const indexById = new Map(sorted.map((u, idx) => [u.id, idx] as const));
	let firstIncomplete: UnitSummary | null = null;

	for (let idx = 0; idx < sorted.length; idx++) {
		const unit = sorted[idx]!;
		if (isBandUnlockedByPlacement(unit.cefrLevel, placedLevel)) {
			map.set(unit.id, null);
			continue;
		}

		if (idx <= 0) {
			map.set(unit.id, null);
			if (!unitCompleted(unit.id, progressById)) firstIncomplete = unit;
			continue;
		}

		const prev = sorted[idx - 1]!;
		if (
			!isBandUnlockedByPlacement(prev.cefrLevel, placedLevel) &&
			!unitCompleted(prev.id, progressById)
		) {
			map.set(unit.id, { kind: 'complete_unit', unitId: prev.id, unitTitle: prev.title });
			if (!firstIncomplete) firstIncomplete = prev;
			continue;
		}

		if (firstIncomplete) {
			map.set(unit.id, {
				kind: 'complete_unit',
				unitId: firstIncomplete.id,
				unitTitle: firstIncomplete.title
			});
			continue;
		}

		// Scan every gate preceding `idx` in definition order (skipping gates unlocked by placement).
		const blockingGate = CHECKPOINT_GATES.find((g) => {
			if (gatePassed(g.id, passedAssessmentIds)) return false;
			if (isBandUnlockedByPlacement(g.cefrLevel, placedLevel)) return false;
			const afterIdx = indexById.get(g.afterUnitId);
			return afterIdx !== undefined && afterIdx < idx;
		});
		if (blockingGate) {
			map.set(unit.id, { kind: 'pass_gate', gate: blockingGate });
			if (!unitCompleted(unit.id, progressById) && !firstIncomplete) firstIncomplete = unit;
			continue;
		}

		map.set(unit.id, null);
		if (!unitCompleted(unit.id, progressById)) firstIncomplete = unit;
	}

	return map;
}

function formatDescriptorEnglish(desc: LockReasonDescriptor | null): string | null {
	if (!desc) return null;
	return desc.kind === 'complete_unit'
		? `Complete ${desc.unitTitle} first.`
		: `Pass ${desc.gate.label} to unlock.`;
}

export function buildLockReasonMap(
	summaries: readonly UnitSummary[],
	progressById: Record<string, ProgressRecord>,
	passedAssessmentIds: Set<string>,
	placedLevel?: CefrLevel
): Map<string, string | null> {
	const descriptors = buildLockReasonDescriptorMap(
		summaries,
		progressById,
		passedAssessmentIds,
		placedLevel
	);
	const map = new Map<string, string | null>();
	for (const [id, desc] of descriptors) {
		map.set(id, formatDescriptorEnglish(desc));
	}
	return map;
}

export function lockReasonDescriptorForUnit(
	unitId: string,
	summaries: readonly UnitSummary[],
	progressById: Record<string, ProgressRecord>,
	passedAssessmentIds: Set<string>,
	placedLevel?: CefrLevel
): LockReasonDescriptor | null {
	return (
		buildLockReasonDescriptorMap(summaries, progressById, passedAssessmentIds, placedLevel).get(
			unitId
		) ?? null
	);
}

export function lockReasonForUnit(
	unitId: string,
	summaries: readonly UnitSummary[],
	progressById: Record<string, ProgressRecord>,
	passedAssessmentIds: Set<string>,
	placedLevel?: CefrLevel
): string | null {
	return (
		buildLockReasonMap(summaries, progressById, passedAssessmentIds, placedLevel).get(unitId) ??
		null
	);
}

export function delfUnlocked(passedAssessmentIds: Set<string>, placedLevel?: CefrLevel): boolean {
	return passedAssessmentIds.has('milestone:A2') || isBandUnlockedByPlacement('A2', placedLevel);
}

export function delfB1Unlocked(passedAssessmentIds: Set<string>, placedLevel?: CefrLevel): boolean {
	return passedAssessmentIds.has('milestone:B1') || isBandUnlockedByPlacement('B1', placedLevel);
}

export function delfB2Unlocked(passedAssessmentIds: Set<string>, placedLevel?: CefrLevel): boolean {
	return passedAssessmentIds.has('milestone:B2') || isBandUnlockedByPlacement('B2', placedLevel);
}

export function dalfC1Unlocked(passedAssessmentIds: Set<string>, placedLevel?: CefrLevel): boolean {
	return passedAssessmentIds.has('milestone:C1') || isBandUnlockedByPlacement('C1', placedLevel);
}

export function gateLockReasonDescriptor(
	gateId: string,
	summaries: readonly UnitSummary[],
	progressById: Record<string, ProgressRecord>,
	passedAssessmentIds: Set<string>,
	placedLevel?: CefrLevel
): LockReasonDescriptor | null {
	const gateIndex = CHECKPOINT_GATES.findIndex((g) => g.id === gateId);
	if (gateIndex < 0) return null;
	const gate = CHECKPOINT_GATES[gateIndex]!;
	if (gatePassed(gate.id, passedAssessmentIds)) return null;
	if (isBandUnlockedByPlacement(gate.cefrLevel, placedLevel)) return null;

	const titleById = new Map(summaries.map((u) => [u.id, u.title] as const));
	for (const unitId of gate.unitIds) {
		if (!unitCompleted(unitId, progressById)) {
			return { kind: 'complete_unit', unitId, unitTitle: titleById.get(unitId) ?? unitId };
		}
	}

	for (let i = 0; i < gateIndex; i++) {
		const prior = CHECKPOINT_GATES[i]!;
		if (isBandUnlockedByPlacement(prior.cefrLevel, placedLevel)) continue;
		if (!gatePassed(prior.id, passedAssessmentIds)) {
			return { kind: 'pass_gate', gate: prior };
		}
	}

	return null;
}

/**
 * Direct-URL access check for checkpoints and CEFR milestones.
 * Returns a human-readable lock reason when prerequisites are unmet, or null when open.
 */
export function gateLockReason(
	gateId: string,
	summaries: readonly UnitSummary[],
	progressById: Record<string, ProgressRecord>,
	passedAssessmentIds: Set<string>,
	placedLevel?: CefrLevel
): string | null {
	return formatDescriptorEnglish(
		gateLockReasonDescriptor(gateId, summaries, progressById, passedAssessmentIds, placedLevel)
	);
}

/** Direct-URL access check for DELF/DALF mock exam slugs. */
export function isExamSlugUnlocked(
	assessmentSlug: string,
	passedAssessmentIds: Set<string>,
	placedLevel?: CefrLevel
): boolean {
	if (assessmentSlug === 'delf-a2') return delfUnlocked(passedAssessmentIds, placedLevel);
	if (assessmentSlug === 'delf-b1') return delfB1Unlocked(passedAssessmentIds, placedLevel);
	if (assessmentSlug === 'delf-b2') return delfB2Unlocked(passedAssessmentIds, placedLevel);
	if (assessmentSlug === 'dalf-c1') return dalfC1Unlocked(passedAssessmentIds, placedLevel);
	return false;
}

/** CEFR milestone level required to unlock a given mock exam slug. */
export function examRequiredLevel(assessmentSlug: string): CefrLevel {
	if (assessmentSlug === 'delf-b1') return 'B1';
	if (assessmentSlug === 'delf-b2') return 'B2';
	if (assessmentSlug === 'dalf-c1') return 'C1';
	return 'A2';
}

export function cefrLevelForUnit(unitId: string): CefrLevel {
	if (unitId.startsWith('c1')) return 'C1';
	if (unitId.startsWith('b2')) return 'B2';
	if (unitId.startsWith('b1')) return 'B1';
	if (unitId.startsWith('a2')) return 'A2';
	return 'A1';
}
