import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
	ONBOARDED_HINT_KEY,
	readOnboardedHint,
	setOnboardedHint,
	syncSettingsMirrors
} from './settingsMirrors';
import { THEME_STORAGE_KEY } from '$lib/theme/apply';
import { localStorageKey as PARAGLIDE_LOCALE_KEY } from '$lib/paraglide/runtime';

function makeLocalStorage() {
	const data = new Map<string, string>();
	return {
		data,
		api: {
			getItem: vi.fn((k: string) => data.get(k) ?? null),
			setItem: vi.fn((k: string, v: string) => {
				data.set(k, v);
			}),
			removeItem: vi.fn((k: string) => {
				data.delete(k);
			})
		}
	};
}

describe('settingsMirrors', () => {
	let store: ReturnType<typeof makeLocalStorage>;

	beforeEach(() => {
		store = makeLocalStorage();
		vi.stubGlobal('localStorage', store.api);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('writes theme, onboarded hint, and Paraglide locale when settings are present', () => {
		syncSettingsMirrors({ theme: 'dark', onboarded: true, uiLanguage: 'ta' });
		expect(store.data.get(THEME_STORAGE_KEY)).toBe('dark');
		expect(store.data.get(ONBOARDED_HINT_KEY)).toBe('1');
		expect(store.data.get(PARAGLIDE_LOCALE_KEY)).toBe('ta');
	});

	it('clears fp-onb-done when onboarded is false while keeping theme and locale', () => {
		store.data.set(ONBOARDED_HINT_KEY, '1');
		syncSettingsMirrors({ theme: 'light', onboarded: false, uiLanguage: 'hi' });
		expect(store.data.get(THEME_STORAGE_KEY)).toBe('light');
		expect(store.data.has(ONBOARDED_HINT_KEY)).toBe(false);
		expect(store.data.get(PARAGLIDE_LOCALE_KEY)).toBe('hi');
	});

	it('removes all three mirrors when settings is null', () => {
		store.data.set(THEME_STORAGE_KEY, 'dark');
		store.data.set(ONBOARDED_HINT_KEY, '1');
		store.data.set(PARAGLIDE_LOCALE_KEY, 'ta');
		syncSettingsMirrors(null);
		expect(store.data.has(THEME_STORAGE_KEY)).toBe(false);
		expect(store.data.has(ONBOARDED_HINT_KEY)).toBe(false);
		expect(store.data.has(PARAGLIDE_LOCALE_KEY)).toBe(false);
	});

	it('reads and updates the onboarded hint safely even when localStorage throws', () => {
		expect(readOnboardedHint()).toBe(false);
		setOnboardedHint(true);
		expect(readOnboardedHint()).toBe(true);
		setOnboardedHint(false);
		expect(readOnboardedHint()).toBe(false);

		vi.stubGlobal('localStorage', {
			getItem: vi.fn(() => {
				throw new Error('blocked');
			}),
			setItem: vi.fn(() => {
				throw new Error('blocked');
			}),
			removeItem: vi.fn(() => {
				throw new Error('blocked');
			})
		});
		expect(() =>
			syncSettingsMirrors({ theme: 'dark', onboarded: true, uiLanguage: 'en' })
		).not.toThrow();
		expect(readOnboardedHint()).toBe(false);
		expect(() => setOnboardedHint(true)).not.toThrow();
	});
});
