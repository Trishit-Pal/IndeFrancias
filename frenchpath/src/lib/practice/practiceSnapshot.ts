// Single-transaction readonly snapshot and zero-FSRS practice deck builders for /practice.
import { readAtomically } from '../db/db';
import {
	SETTINGS_KEY,
	type DifficultyTier,
	type MistakeRecord,
	type NativeLanguage,
	type ProgressRecord,
	type SrsCard
} from '../db/schema';
import { normalizeSettings } from '../db/repositories/settings';
import { listUnitSummaries, loadUnit, totalSyllabusWordCount } from '../content/loader';
import { buildLexicon, type Lexicon } from '../content/lexicon';
import type { Card, Exercise, Unit } from '../content/schema';
import { computeUnitStatesWithGates } from '../lesson/gates';
import { selectTrickyCards } from '../srs/practiceQueue';
import { parseCardId } from '../srs/review';

export const QUICK_DRILL_BATCH = 8;
export const MISTAKE_RETRY_BATCH = 10;
export const STARTER_DRILL_UNIT_ID = 'a1-unit-01';

export interface PracticeSnapshot {
	learnedCards: number;
	totalWords: number;
	learnedPct: number;
	nativeLanguage: NativeLanguage;
	difficultyTier: DifficultyTier;
	trickyPool: SrsCard[];
	activeMistakes: MistakeRecord[];
}

export interface QuickDrillItem {
	key: string;
	card: Card;
	lexicon: Lexicon;
}

export interface QuickDrillDeck {
	source: 'learned' | 'starter';
	items: QuickDrillItem[];
}

export interface MistakeRetryItem {
	mistake: MistakeRecord;
	unitTitle: string;
	exercise: Exercise;
	lexicon: Lexicon;
}

export async function loadPracticeSnapshot(): Promise<PracticeSnapshot> {
	const summaries = listUnitSummaries();
	const totalWords = totalSyllabusWordCount();
	return readAtomically(
		['settings', 'progress', 'assessments', 'srsCards', 'mistakes'],
		async (tx) => {
			const [rawSettings, progressRows, assessments, srsCards, allMistakes] = await Promise.all([
				tx.objectStore('settings').get(SETTINGS_KEY),
				tx.objectStore('progress').getAll(),
				tx.objectStore('assessments').getAll(),
				tx.objectStore('srsCards').getAll(),
				tx.objectStore('mistakes').getAll()
			]);
			const settings = normalizeSettings(rawSettings);
			const progressById: Record<string, ProgressRecord> = Object.fromEntries(
				progressRows.map((row) => [row.lessonId, row])
			);
			const passedIds = new Set(
				assessments.filter((a) => a.xpAwarded > 0).map((a) => a.assessmentId)
			);
			const unitStates = computeUnitStatesWithGates(
				summaries,
				progressById,
				passedIds,
				settings.placedLevel
			);

			const learnedCards = srsCards.length;
			const learnedPct =
				totalWords === 0 ? 0 : Math.min(100, Math.round((learnedCards / totalWords) * 100));
			const activeMistakes = allMistakes
				.filter((row) => {
					if (row.resolvedAt !== null) return false;
					const state = unitStates.get(row.unitId);
					return state === 'available' || state === 'completed';
				})
				.sort((a, b) => b.lastMissedAt - a.lastMissedAt);

			return {
				learnedCards,
				totalWords,
				learnedPct,
				nativeLanguage: settings.nativeLanguage,
				difficultyTier: settings.difficultyTier,
				trickyPool: selectTrickyCards(srsCards, QUICK_DRILL_BATCH),
				activeMistakes
			};
		}
	);
}

/**
 * Resolves a compact practice flashcard deck without mutating FSRS or XP.
 * Uses the learner's tricky/learned cards when available, falling back to A1 Unit 1
 * starter cards so Day-1 learners can practise immediately in one tap.
 */
export async function buildQuickDrillDeck(
	trickyPool: readonly SrsCard[],
	nativeLanguage: NativeLanguage,
	limit: number = QUICK_DRILL_BATCH
): Promise<QuickDrillDeck> {
	const items: QuickDrillItem[] = [];
	const seen = new Set<string>();

	if (trickyPool.length > 0) {
		const unitIds = [...new Set(trickyPool.map((c) => parseCardId(c.cardId).unitId))];
		const loadedUnits = await Promise.all(unitIds.map((id) => loadUnit(id).catch(() => null)));
		const byId = new Map<string, Unit>();
		for (const unit of loadedUnits) {
			if (unit) byId.set(unit.id, unit);
		}

		for (const srs of trickyPool) {
			const { unitId, contentId } = parseCardId(srs.cardId);
			const card = byId.get(unitId)?.cards.find((c) => c.id === contentId);
			if (!card || seen.has(srs.cardId)) continue;
			seen.add(srs.cardId);
			items.push({
				key: srs.cardId,
				card,
				lexicon: buildLexicon([card], nativeLanguage)
			});
			if (items.length >= limit) break;
		}
	}

	if (items.length > 0) {
		return { source: 'learned', items };
	}

	const starterUnit = await loadUnit(STARTER_DRILL_UNIT_ID);
	const starterItems: QuickDrillItem[] = starterUnit.cards.slice(0, limit).map((card) => ({
		key: `${starterUnit.id}:${card.id}`,
		card,
		lexicon: buildLexicon([card], nativeLanguage)
	}));
	return { source: 'starter', items: starterItems };
}

/**
 * Resolves active mistake records into playable Exercise items without altering FSRS or XP.
 */
export async function buildMistakeRetryDeck(
	mistakes: readonly MistakeRecord[],
	nativeLanguage: NativeLanguage,
	limit: number = MISTAKE_RETRY_BATCH
): Promise<MistakeRetryItem[]> {
	if (mistakes.length === 0) return [];
	const slice = mistakes.slice(0, limit);
	const unitIds = [...new Set(slice.map((m) => m.unitId))];
	const loadedUnits = await Promise.all(unitIds.map((id) => loadUnit(id).catch(() => null)));
	const byId = new Map<string, Unit>();
	for (const unit of loadedUnits) {
		if (unit) byId.set(unit.id, unit);
	}

	const items: MistakeRetryItem[] = [];
	for (const mistake of slice) {
		const unit = byId.get(mistake.unitId);
		const exercise = unit?.exercises.find((ex) => ex.id === mistake.exerciseId);
		if (!unit || !exercise) continue;
		items.push({
			mistake,
			unitTitle: unit.title,
			exercise,
			lexicon: buildLexicon(unit.cards, nativeLanguage)
		});
	}
	return items;
}
