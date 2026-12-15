// Offline searchable vocabulary index for /lexicon.
// Default "My learned words" loads only the unit packs referenced by `srsCards`;
// "All syllabus" loads all 58 packs lazily on demand and caches them in memory.
import type { Card, Unit } from './schema';
import { getGloss } from './gloss';
import * as contentLoader from './loader';
import type { CefrLevel, NativeLanguage, SrsCard } from '$lib/db/schema';
import { classifyMemoryStage, type MemoryStage } from '$lib/gamification/learningAnalytics';

export interface LexiconEntry {
	id: string;
	unitId: string;
	unitTitle: string;
	cefrLevel: CefrLevel;
	french: string;
	gender: Card['gender'];
	ipa?: string;
	nativeGloss: string;
	englishGloss: string;
	exampleFrench?: string;
	exampleGloss?: string;
	stage?: MemoryStage;
	searchHaystack: string;
}

export interface LexiconFilter {
	query: string;
	cefrLevel: CefrLevel | 'ALL';
}

/** Strips Latin combining diacritics and lowercases so "cafe" matches "café". */
export function normalizeLexiconQuery(value: string): string {
	return value
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.trim();
}

/** Extracts the unitId prefix from `srsCardId` (`unitId:contentId`). */
export function unitIdFromSrsCardId(cardId: string): string | null {
	const sep = cardId.indexOf(':');
	if (sep <= 0) return null;
	return cardId.slice(0, sep);
}

function toLexiconEntry(
	unit: Unit,
	card: Card,
	nativeLanguage: NativeLanguage,
	stage?: MemoryStage
): LexiconEntry {
	const nativeGloss = getGloss(card, nativeLanguage).primary;
	const englishGloss = getGloss(card, 'en').primary;
	const exampleFrench = card.example?.french;
	const exampleGloss = card.example ? getGloss(card.example, nativeLanguage).primary : undefined;
	const parts = [card.french, ...(card.forms ?? []), nativeGloss, englishGloss, unit.title];
	return {
		id: `${unit.id}:${card.id}`,
		unitId: unit.id,
		unitTitle: unit.title,
		cefrLevel: card.cefrLevel,
		french: card.french,
		gender: card.gender,
		ipa: card.ipa,
		nativeGloss,
		englishGloss,
		exampleFrench,
		exampleGloss,
		stage,
		searchHaystack: normalizeLexiconQuery(parts.join(' '))
	};
}

/** Pure builder over already-loaded units; optionally filtered to learned `srsCards` only. */
export function buildLexiconEntries(
	units: readonly Unit[],
	nativeLanguage: NativeLanguage,
	srsCards: readonly SrsCard[] = [],
	learnedOnly = false
): LexiconEntry[] {
	const stageByKey = new Map<string, MemoryStage>();
	for (const srs of srsCards) {
		stageByKey.set(srs.cardId, classifyMemoryStage(srs));
	}

	const entries: LexiconEntry[] = [];
	const seenIds = new Set<string>();

	for (const unit of units) {
		for (const card of unit.cards) {
			const key = `${unit.id}:${card.id}`;
			if (seenIds.has(key)) continue;
			const stage = stageByKey.get(key);
			if (learnedOnly && !stage) continue;
			seenIds.add(key);
			entries.push(toLexiconEntry(unit, card, nativeLanguage, stage));
		}
	}

	return entries.sort((a, b) => a.french.localeCompare(b.french, 'fr'));
}

/** Loads only the unit packs referenced by `srsCards` for instant default lexicon startup. */
export async function loadLearnedLexicon(
	srsCards: readonly SrsCard[],
	nativeLanguage: NativeLanguage
): Promise<LexiconEntry[]> {
	const unitIds = [
		...new Set(srsCards.map((c) => unitIdFromSrsCardId(c.cardId)).filter(Boolean))
	] as string[];
	if (unitIds.length === 0) return [];
	const loaded = await Promise.all(
		unitIds.map((id) => contentLoader.loadUnit(id).catch(() => null))
	);
	const units = loaded.filter((u): u is Unit => u !== null);
	return buildLexiconEntries(units, nativeLanguage, srsCards, true);
}

let allUnitsPromise: Promise<Unit[]> | null = null;

/** Clears the session syllabus cache (test helper). */
export function resetSyllabusCacheForTest(): void {
	allUnitsPromise = null;
}

/** Lazily loads all 58 syllabus units on demand (memoised for the session, cleared on failure). */
export async function loadAllSyllabusLexicon(
	srsCards: readonly SrsCard[],
	nativeLanguage: NativeLanguage
): Promise<LexiconEntry[]> {
	if (!allUnitsPromise) {
		const summaries = contentLoader.listUnitSummaries();
		const pending = Promise.all(summaries.map((s) => contentLoader.loadUnit(s.id))).catch(
			(err: unknown) => {
				if (allUnitsPromise === pending) allUnitsPromise = null;
				throw err;
			}
		);
		allUnitsPromise = pending;
	}
	const units = await allUnitsPromise;
	return buildLexiconEntries(units, nativeLanguage, srsCards, false);
}

/** Filters lexicon entries by CEFR band and diacritic-insensitive search query. */
export function filterLexiconEntries(
	entries: readonly LexiconEntry[],
	filter: LexiconFilter
): LexiconEntry[] {
	const q = normalizeLexiconQuery(filter.query);
	return entries.filter((entry) => {
		if (filter.cefrLevel !== 'ALL' && entry.cefrLevel !== filter.cefrLevel) return false;
		if (!q) return true;
		return entry.searchHaystack.includes(q);
	});
}
