// Owns the localStorage boot mirrors read before IndexedDB opens on cold load:
// theme (static/theme-init.js), onboarding fast-path (Home), and Paraglide locale.
import type { Settings } from '../db/schema';
import { THEME_STORAGE_KEY } from '../theme/apply';
import { localStorageKey as PARAGLIDE_LOCALE_KEY } from '../paraglide/runtime';

export const ONBOARDED_HINT_KEY = 'fp-onb-done';

function safeSetItem(key: string, value: string): void {
	try {
		if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
	} catch {
		// Private mode or blocked storage: IndexedDB remains the source of truth.
	}
}

function safeRemoveItem(key: string): void {
	try {
		if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
	} catch {
		// Private mode or blocked storage: IndexedDB remains the source of truth.
	}
}

export function readOnboardedHint(): boolean {
	try {
		return typeof localStorage !== 'undefined' && localStorage.getItem(ONBOARDED_HINT_KEY) === '1';
	} catch {
		return false;
	}
}

export function setOnboardedHint(done: boolean): void {
	if (done) safeSetItem(ONBOARDED_HINT_KEY, '1');
	else safeRemoveItem(ONBOARDED_HINT_KEY);
}

/**
 * Aligns localStorage boot mirrors with the committed IndexedDB settings row.
 * Best-effort: restricted storage must never turn a committed restore/merge into an error.
 */
export function syncSettingsMirrors(
	settings: Pick<Settings, 'theme' | 'onboarded' | 'uiLanguage'> | null
): void {
	if (!settings) {
		safeRemoveItem(THEME_STORAGE_KEY);
		safeRemoveItem(ONBOARDED_HINT_KEY);
		safeRemoveItem(PARAGLIDE_LOCALE_KEY);
		return;
	}
	safeSetItem(THEME_STORAGE_KEY, settings.theme);
	setOnboardedHint(settings.onboarded);
	safeSetItem(PARAGLIDE_LOCALE_KEY, settings.uiLanguage);
}
