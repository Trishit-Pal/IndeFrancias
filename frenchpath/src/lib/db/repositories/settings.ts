import { getDB, writeAtomically } from '../db';
import { DEFAULT_SETTINGS, SETTINGS_KEY, type Settings } from '../schema';
import { xpFromPreset } from '$lib/profile/types';

export function normalizeSettings(stored: Partial<Settings> | undefined): Settings {
	const merged = { ...DEFAULT_SETTINGS, ...stored };
	if (stored?.dailyGoalPreset && stored.dailyGoalXp === undefined) {
		merged.dailyGoalXp = xpFromPreset(stored.dailyGoalPreset);
	}
	if (merged.placedLevel === undefined) {
		delete merged.placedLevel;
	}
	return merged;
}

/** Current settings, with defaults filled in for any missing field. */
export async function getSettings(): Promise<Settings> {
	const stored = await (await getDB()).get('settings', SETTINGS_KEY);
	return normalizeSettings(stored);
}

/**
 * Atomically reads current settings, applies `updater`, merges the resulting
 * patch, and persists in ONE readwrite transaction so concurrent updates cannot
 * overwrite each other's changes (e.g. array fields).
 */
export function updateSettings(
	updater: (current: Settings) => Partial<Settings>
): Promise<Settings> {
	return writeAtomically(['settings'], async (tx) => {
		const store = tx.objectStore('settings');
		const current = normalizeSettings(await store.get(SETTINGS_KEY));
		const patch = updater(current);
		const next: Settings = normalizeSettings({ ...current, ...patch });
		if (patch.dailyGoalPreset !== undefined && patch.dailyGoalXp === undefined) {
			next.dailyGoalXp = xpFromPreset(patch.dailyGoalPreset);
		}
		await store.put(next, SETTINGS_KEY);
		return next;
	});
}

/** Immutably merges `patch` into the stored settings and returns the result. */
export function saveSettings(patch: Partial<Settings>): Promise<Settings> {
	return updateSettings(() => patch);
}
