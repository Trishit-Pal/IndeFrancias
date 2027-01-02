import { getDB, writeAtomically } from '../db';
import type { CefrLevel, MistakeRecord, MistakeSource } from '../schema';

const MAX_ANSWER_LENGTH = 512;
const MAX_RUBRIC_RULES = 20;
const MAX_MISTAKE_ROWS = 2_000;

export function makeMistakeId(unitId: string, exerciseId: string): string {
	return `${unitId}::${exerciseId}`;
}

export async function getMistake(id: string): Promise<MistakeRecord | undefined> {
	return (await getDB()).get('mistakes', id);
}

export async function getAllMistakes(): Promise<MistakeRecord[]> {
	return (await getDB()).getAll('mistakes');
}

export async function getMistakesByLevel(level: CefrLevel): Promise<MistakeRecord[]> {
	return (await getDB()).getAllFromIndex('mistakes', 'cefrLevel', level);
}

export async function getActiveMistakes(): Promise<MistakeRecord[]> {
	const all = await getAllMistakes();
	return all
		.filter((row) => row.resolvedAt === null)
		.sort((a, b) => b.lastMissedAt - a.lastMissedAt);
}

export async function countActiveMistakes(): Promise<number> {
	const tx = (await getDB()).transaction('mistakes', 'readonly');
	let active = 0;
	let cursor = await tx.store.openCursor();
	while (cursor) {
		if (cursor.value.resolvedAt === null) active++;
		cursor = await cursor.continue();
	}
	await tx.done;
	return active;
}

export async function putMistake(record: MistakeRecord): Promise<void> {
	await (await getDB()).put('mistakes', record);
}

export interface RecordMistakeInput {
	source: MistakeSource;
	unitId: string;
	exerciseId: string;
	exerciseType: string;
	cefrLevel: CefrLevel;
	lastWrongAnswer: string;
	rubricRuleIds?: readonly string[];
	now?: number;
}

/**
 * Records or re-opens an exercise mistake atomically while respecting the
 * backup schema's length and row-count ceilings.
 */
export async function recordMistake(input: RecordMistakeInput): Promise<MistakeRecord> {
	const id = makeMistakeId(input.unitId, input.exerciseId);
	const now = input.now ?? Date.now();
	const safeAnswer = input.lastWrongAnswer.trim().slice(0, MAX_ANSWER_LENGTH);
	const incomingRules = (input.rubricRuleIds ?? []).filter(Boolean);

	return writeAtomically(['mistakes'], async (tx) => {
		const store = tx.objectStore('mistakes');
		const existing = await store.get(id);

		const mergedRules = existing
			? [...new Set([...existing.rubricRuleIds, ...incomingRules])].slice(0, MAX_RUBRIC_RULES)
			: [...new Set(incomingRules)].slice(0, MAX_RUBRIC_RULES);

		const next: MistakeRecord = {
			id,
			source: input.source,
			unitId: input.unitId,
			exerciseId: input.exerciseId,
			exerciseType: input.exerciseType,
			cefrLevel: input.cefrLevel,
			lastWrongAnswer: safeAnswer,
			rubricRuleIds: mergedRules,
			missCount: (existing?.missCount ?? 0) + 1,
			lastMissedAt: now,
			resolvedAt: null
		};

		if (!existing) {
			const count = await store.count();
			if (count >= MAX_MISTAKE_ROWS) {
				const all = await store.getAll();
				const oldestResolved = all
					.filter((r) => r.resolvedAt !== null)
					.sort((a, b) => (a.resolvedAt ?? 0) - (b.resolvedAt ?? 0))[0];
				const evict = oldestResolved ?? all.sort((a, b) => a.lastMissedAt - b.lastMissedAt)[0];
				if (evict) await store.delete(evict.id);
			}
		}

		await store.put(next);
		return next;
	});
}

/** Marks an active mistake cleared after a clean retry without deleting history. */
export async function resolveMistake(
	id: string,
	now: number = Date.now()
): Promise<MistakeRecord | undefined> {
	return writeAtomically(['mistakes'], async (tx) => {
		const store = tx.objectStore('mistakes');
		const existing = await store.get(id);
		if (!existing) return undefined;
		const resolved: MistakeRecord = { ...existing, resolvedAt: now };
		await store.put(resolved);
		return resolved;
	});
}

export async function deleteMistake(id: string): Promise<void> {
	await (await getDB()).delete('mistakes', id);
}
