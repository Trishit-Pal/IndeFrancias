import type { SrsCard } from '$lib/db/schema';

/** Cards per unscheduled practice round. */
export const DEFAULT_PRACTICE_BATCH = 10;

/**
 * The cards worth drilling when nothing is due: most forgotten first, then hardest, then
 * the shakiest memory. Pure and deterministic; the caller never reschedules these cards.
 */
export function selectTrickyCards(
	cards: readonly SrsCard[],
	limit: number = DEFAULT_PRACTICE_BATCH
): SrsCard[] {
	return [...cards]
		.sort(
			(a, b) =>
				b.lapses - a.lapses ||
				b.difficulty - a.difficulty ||
				a.stability - b.stability ||
				a.cardId.localeCompare(b.cardId)
		)
		.slice(0, Math.max(0, limit));
}
