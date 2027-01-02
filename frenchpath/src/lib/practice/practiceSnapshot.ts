// Single-transaction readonly snapshot and zero-FSRS quick drill deck builder for /practice.
import { readAtomically } from '../db/db';
import { SETTINGS_KEY, type DifficultyTier, type NativeLanguage, type SrsCard } from '../db/schema';
import { normalizeSettings } from '../db/repositories/settings';
import { loadUnit, totalSyllabusWordCount } from '../content/loader';
import { buildLexicon, type Lexicon } from '../content/lexicon';
import type { Card, Unit } from '../content/schema';
import { selectTrickyCards } from '../srs/practiceQueue';
import { parseCardId } from '../srs/review';

export const QUICK_DRILL_BATCH = 8;
export const STARTER_DRILL_UNIT_ID = 'a1-unit-01';

export interface PracticeSnapshot {
	learnedCards: number;
	totalWords: number;
	learnedPct: number;
	nativeLanguage: NativeLanguage;
	difficultyTier: DifficultyTier;
	trickyPool: SrsCard[];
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

export async function loadPracticeSnapshot(): Promise<PracticeSnapshot> {
	const totalWords = totalSyllabusWordCount();
	return readAtomically(['settings', 'srsCards'], async (tx) => {
		const [rawSettings, srsCards] = await Promise.all([
			tx.objectStore('settings').get(SETTINGS_KEY),
			tx.objectStore('srsCards').getAll()
		]);
		const settings = normalizeSettings(rawSettings);
		const learnedCards = srsCards.length;
		const learnedPct =
			totalWords === 0 ? 0 : Math.min(100, Math.round((learnedCards / totalWords) * 100));
		return {
			learnedCards,
			totalWords,
			learnedPct,
			nativeLanguage: settings.nativeLanguage,
			difficultyTier: settings.difficultyTier,
			trickyPool: selectTrickyCards(srsCards, QUICK_DRILL_BATCH)
		};
	});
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
