import { getDB } from '../db';
import type { CefrLevel, MistakeRecord } from '../schema';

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

export async function deleteMistake(id: string): Promise<void> {
	await (await getDB()).delete('mistakes', id);
}
