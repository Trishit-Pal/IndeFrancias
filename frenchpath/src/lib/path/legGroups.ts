import type { UnitSummary } from '$lib/content/schema';
import type { LessonStatus } from '$lib/db/schema';
import { CHECKPOINT_GATES } from '$lib/lesson/gates';

/** A run of units that ends at a checkpoint (or the tail of a city with no checkpoint left). */
export interface UnitLegGroup {
	id: string;
	units: UnitSummary[];
	fromOrder: number;
	toOrder: number;
	completedCount: number;
	/** Some unit is playable or done, or this is the first group (a city preview is never empty). */
	openByDefault: boolean;
	/** One reason for the whole group when every unit in it is locked, else null. */
	lockReason: string | null;
}

/**
 * Splits one city's units into checkpoint legs so a long, mostly locked list collapses into
 * a few summaries. `units` must already be sorted by order.
 */
export function buildUnitLegGroups(
	units: readonly UnitSummary[],
	states: ReadonlyMap<string, LessonStatus>,
	lockReasons: ReadonlyMap<string, string | null>
): UnitLegGroup[] {
	const inCity = new Set(units.map((u) => u.id));
	const chunks: UnitSummary[][] = [];
	const used = new Set<string>();

	for (const gate of CHECKPOINT_GATES) {
		if (gate.kind !== 'checkpoint') continue;
		if (!gate.unitIds.every((id) => inCity.has(id))) continue;
		const chunk = units.filter((u) => gate.unitIds.includes(u.id));
		if (chunk.length === 0) continue;
		chunks.push(chunk);
		for (const u of chunk) used.add(u.id);
	}
	const rest = units.filter((u) => !used.has(u.id));
	if (rest.length > 0) chunks.push(rest);
	chunks.sort((a, b) => a[0]!.order - b[0]!.order);

	return chunks.map((chunk, index) => {
		const status = (u: UnitSummary) => states.get(u.id) ?? 'locked';
		const allLocked = chunk.every((u) => status(u) === 'locked');
		return {
			id: `${chunk[0]!.id}..${chunk[chunk.length - 1]!.id}`,
			units: chunk,
			fromOrder: chunk[0]!.order,
			toOrder: chunk[chunk.length - 1]!.order,
			completedCount: chunk.filter((u) => status(u) === 'completed').length,
			openByDefault: index === 0 || !allLocked,
			lockReason: allLocked ? (lockReasons.get(chunk[0]!.id) ?? null) : null
		};
	});
}
