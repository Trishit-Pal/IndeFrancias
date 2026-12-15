// Deterministic adaptive CEFR placement quiz (A1 -> B2, 3 objective items per band).
// Unlocks bands strictly below the placed level via Settings.placedLevel without
// creating fake XP, ProgressRecords, Passport Stamps, or SRS cards.
import type { Exercise, Unit } from '$lib/content/schema';
import { loadUnit } from '$lib/content/loader';
import { settingsRepo } from '$lib/db';
import type { CefrLevel, Settings } from '$lib/db/schema';

export const PLACEMENT_BANDS = ['A1', 'A2', 'B1', 'B2'] as const;
export type PlacementBand = (typeof PLACEMENT_BANDS)[number];

export const QUESTIONS_PER_BAND = 3;
export const BAND_PASS_THRESHOLD = 2;

/** Three representative units per band (early, mid, late) for reliable CEFR discrimination. */
export const PLACEMENT_UNIT_IDS: Record<PlacementBand, readonly [string, string, string]> = {
	A1: ['a1-unit-02', 'a1-unit-06', 'a1-unit-10'],
	A2: ['a2-unit-02', 'a2-unit-06', 'a2-unit-10'],
	B1: ['b1-unit-02', 'b1-unit-06', 'b1-unit-10'],
	B2: ['b2-unit-02', 'b2-unit-06', 'b2-unit-10']
};

export interface PlacementQuestion {
	band: PlacementBand;
	unitId: string;
	exercise: Exercise;
}

export interface PlacementBandScore {
	band: PlacementBand;
	correct: number;
	total: number;
	passed: boolean;
}

export interface PlacementOutcome {
	placedLevel: CefrLevel;
	bandScores: PlacementBandScore[];
}

const PREFERRED_TYPES: readonly Exercise['type'][] = [
	'mcq',
	'conjugation',
	'gender',
	'cloze',
	'reorder',
	'matching'
];

/** Picks one deterministic, non-audio objective exercise from a unit for placement testing. */
export function pickObjectiveExercise(unit: Unit): Exercise | null {
	for (const type of PREFERRED_TYPES) {
		const found = unit.exercises.find((ex) => ex.type === type);
		if (found) return found;
	}
	return null;
}

/** Loads the 3 deterministic placement questions for a single CEFR band. */
export async function loadPlacementBand(band: PlacementBand): Promise<PlacementQuestion[]> {
	const unitIds = PLACEMENT_UNIT_IDS[band];
	const units = await Promise.all(unitIds.map((id) => loadUnit(id)));
	const items: PlacementQuestion[] = [];
	for (const unit of units) {
		const exercise = pickObjectiveExercise(unit);
		if (exercise) items.push({ band, unitId: unit.id, exercise });
	}
	return items;
}

/** True when a learner did not reach the threshold in the current band and placement should conclude. */
export function shouldStopAfterBand(correctInBand: number): boolean {
	return correctInBand < BAND_PASS_THRESHOLD;
}

/**
 * Computes the starting CEFR level from sequential band results (A1 -> B2).
 * Passing A1 places into A2; passing A1..B1 places into B2; passing A1..B2 places into C1.
 */
export function evaluatePlacement(scores: readonly PlacementBandScore[]): PlacementOutcome {
	const nextAfter: Record<PlacementBand, CefrLevel> = {
		A1: 'A2',
		A2: 'B1',
		B1: 'B2',
		B2: 'C1'
	};
	let placedLevel: CefrLevel = 'A1';
	const normalized: PlacementBandScore[] = [];

	for (const band of PLACEMENT_BANDS) {
		const rec = scores.find((s) => s.band === band);
		if (!rec) break;
		const passed = rec.correct >= BAND_PASS_THRESHOLD;
		normalized.push({ ...rec, passed });
		if (!passed) break;
		placedLevel = nextAfter[band];
	}

	return { placedLevel, bandScores: normalized };
}

/** First unit id for a given CEFR starting level. */
export function startingUnitIdForLevel(level: CefrLevel): string {
	return `${level.toLowerCase()}-unit-01`;
}

/**
 * Persists the learner's starting level without writing fake progress, XP, or SRS cards.
 * Marks onboarding complete so direct `/placement` visitors land on their unlocked path.
 * Placing at A1 clears `placedLevel` so the standard beginner sequence applies.
 */
export async function applyPlacementLevel(level: CefrLevel): Promise<Settings> {
	const saved = await settingsRepo.saveSettings({
		onboarded: true,
		placedLevel: level === 'A1' ? undefined : level
	});
	try {
		if (typeof localStorage !== 'undefined') {
			localStorage.setItem('fp-onb-done', '1');
		}
	} catch {
		// Private mode or restricted storage — IndexedDB remains the source of truth.
	}
	return saved;
}
