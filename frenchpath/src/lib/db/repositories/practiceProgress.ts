import { getDB } from '../db';
import type { CefrLevel, PracticeKind, PracticeProgressRecord } from '../schema';

export async function getPracticeProgress(id: string): Promise<PracticeProgressRecord | undefined> {
	return (await getDB()).get('practiceProgress', id);
}

export async function getAllPracticeProgress(): Promise<PracticeProgressRecord[]> {
	return (await getDB()).getAll('practiceProgress');
}

export async function getPracticeProgressByKind(
	kind: PracticeKind
): Promise<PracticeProgressRecord[]> {
	return (await getDB()).getAllFromIndex('practiceProgress', 'kind', kind);
}

export async function getPracticeProgressByLevel(
	level: CefrLevel
): Promise<PracticeProgressRecord[]> {
	return (await getDB()).getAllFromIndex('practiceProgress', 'cefrLevel', level);
}

export async function putPracticeProgress(record: PracticeProgressRecord): Promise<void> {
	await (await getDB()).put('practiceProgress', record);
}
