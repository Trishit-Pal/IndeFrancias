import { describe, it, expect, vi, beforeEach } from 'vitest';
import { applyTheme, isDarkTheme, THEME_STORAGE_KEY } from './apply';

class FakeClassList {
	private classes = new Set<string>();
	add(...tokens: string[]) {
		for (const t of tokens) this.classes.add(t);
	}
	remove(...tokens: string[]) {
		for (const t of tokens) this.classes.delete(t);
	}
	contains(token: string) {
		return this.classes.has(token);
	}
}

describe('isDarkTheme', () => {
	it('returns true for dark and false for light', () => {
		expect(isDarkTheme('dark')).toBe(true);
		expect(isDarkTheme('light')).toBe(false);
	});
});

describe('applyTheme', () => {
	let classList: FakeClassList;
	let meta: { setAttribute: ReturnType<typeof vi.fn> };
	let storage: Map<string, string>;

	beforeEach(() => {
		classList = new FakeClassList();
		meta = { setAttribute: vi.fn() };
		storage = new Map<string, string>();
		vi.stubGlobal('document', {
			documentElement: { classList },
			querySelector: vi.fn(() => meta)
		});
		vi.stubGlobal('localStorage', {
			setItem: vi.fn((k: string, v: string) => storage.set(k, v)),
			getItem: vi.fn((k: string) => storage.get(k) ?? null)
		});
		vi.stubGlobal('window', {
			matchMedia: vi.fn(() => ({
				matches: true,
				addEventListener: vi.fn(),
				removeEventListener: vi.fn()
			}))
		});
	});

	it('applies light class, syncs light theme-color meta, and mirrors to localStorage', () => {
		applyTheme('light');
		expect(classList.contains('light')).toBe(true);
		expect(classList.contains('dark')).toBe(false);
		expect(meta.setAttribute).toHaveBeenCalledWith('content', '#f7f3ec');
		expect(storage.get(THEME_STORAGE_KEY)).toBe('light');
	});

	it('applies dark class, syncs dark theme-color meta, and mirrors to localStorage', () => {
		applyTheme('dark');
		expect(classList.contains('dark')).toBe(true);
		expect(classList.contains('light')).toBe(false);
		expect(meta.setAttribute).toHaveBeenCalledWith('content', '#14110f');
		expect(storage.get(THEME_STORAGE_KEY)).toBe('dark');
	});

	it('follows system preference for system theme and survives blocked storage', () => {
		vi.stubGlobal('localStorage', {
			setItem: vi.fn(() => {
				throw new Error('blocked');
			})
		});
		applyTheme('system');
		expect(classList.contains('dark')).toBe(true);
		expect(meta.setAttribute).toHaveBeenCalledWith('content', '#14110f');
	});

	it('updates every theme-color meta tag when querySelectorAll is present', () => {
		const metaA = { setAttribute: vi.fn() };
		const metaB = { setAttribute: vi.fn() };
		vi.stubGlobal('document', {
			documentElement: { classList },
			querySelectorAll: vi.fn(() => [metaA, metaB]),
			querySelector: vi.fn(() => metaA)
		});
		applyTheme('dark');
		expect(metaA.setAttribute).toHaveBeenCalledWith('content', '#14110f');
		expect(metaB.setAttribute).toHaveBeenCalledWith('content', '#14110f');
	});
});
