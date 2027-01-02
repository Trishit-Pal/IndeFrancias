import type { Theme } from '$lib/db/schema';

const THEME_COLOR_LIGHT = '#f7f3ec';
const THEME_COLOR_DARK = '#14110f';
export const THEME_STORAGE_KEY = 'frenchpath:theme';

/** Resolve whether the UI should render in dark mode. */
export function isDarkTheme(theme: Theme): boolean {
	if (theme === 'dark') return true;
	if (theme === 'light') return false;
	return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/** Apply theme class on `<html>`, mirror preference for zero-flash boot, and sync theme-color. */
export function applyTheme(theme: Theme): void {
	const root = document.documentElement;
	root.classList.remove('light', 'dark');
	const dark = isDarkTheme(theme);
	root.classList.add(dark ? 'dark' : 'light');

	try {
		if (typeof localStorage !== 'undefined') localStorage.setItem(THEME_STORAGE_KEY, theme);
	} catch {
		// Blocked storage (private mode / quota): live theme still applies normally.
	}

	const color = dark ? THEME_COLOR_DARK : THEME_COLOR_LIGHT;
	const metas =
		typeof document.querySelectorAll === 'function'
			? document.querySelectorAll('meta[name="theme-color"]')
			: [];
	if (metas.length > 0) {
		for (const meta of metas) meta.setAttribute('content', color);
	} else {
		const single = document.querySelector?.('meta[name="theme-color"]');
		if (single) single.setAttribute('content', color);
	}
}

/** Re-apply when OS preference changes (caller should re-read settings). */
export function watchSystemTheme(onSystemChange: () => void): () => void {
	const mq = window.matchMedia('(prefers-color-scheme: dark)');
	mq.addEventListener('change', onSystemChange);
	return () => mq.removeEventListener('change', onSystemChange);
}
