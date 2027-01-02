import { describe, expect, it } from 'vitest';
import {
	IOS_WEBKIT_BACKUP_NUDGE_DAYS,
	isIosWebKitBrowserTab,
	shouldShowBackupNudge
} from './persist';

const NOW = Date.parse('2026-01-30T12:00:00Z');
const DAY_MS = 86_400_000;
const iso = (daysAgo: number) => new Date(NOW - daysAgo * DAY_MS).toISOString();
const base = { persisted: false, lastExportAt: null, hasProgress: true, now: NOW };

describe('shouldShowBackupNudge', () => {
	it('shows when unprotected, never exported and there is progress', () => {
		expect(shouldShowBackupNudge(base)).toBe(true);
	});

	it('shows when the last export is older than 14 days', () => {
		expect(shouldShowBackupNudge({ ...base, lastExportAt: iso(15) })).toBe(true);
	});

	it('stays quiet after a recent export', () => {
		expect(shouldShowBackupNudge({ ...base, lastExportAt: iso(3) })).toBe(false);
	});

	it('stays quiet when storage is persistent', () => {
		expect(shouldShowBackupNudge({ ...base, persisted: true })).toBe(false);
	});

	it('stays quiet when there is nothing worth saving', () => {
		expect(shouldShowBackupNudge({ ...base, hasProgress: false })).toBe(false);
	});

	it('treats an unparseable export date as never exported', () => {
		expect(shouldShowBackupNudge({ ...base, lastExportAt: 'garbage' })).toBe(true);
	});

	it('lowers the nudge threshold to 3 days in iOS WebKit browser tabs', () => {
		expect(IOS_WEBKIT_BACKUP_NUDGE_DAYS).toBe(3);
		expect(shouldShowBackupNudge({ ...base, lastExportAt: iso(4), iosBrowserTab: true })).toBe(
			true
		);
		expect(shouldShowBackupNudge({ ...base, lastExportAt: iso(2), iosBrowserTab: true })).toBe(
			false
		);
		expect(shouldShowBackupNudge({ ...base, lastExportAt: iso(4), iosBrowserTab: false })).toBe(
			false
		);
	});
});

describe('isIosWebKitBrowserTab', () => {
	const iphoneSafari =
		'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
	const iphoneChrome =
		'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/123.0.0.0 Mobile/15E148 Safari/604.1';
	const ipadDesktopMode =
		'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
	const androidChrome =
		'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';

	it('flags non-standalone iPhone Safari, iOS Chrome, and touch iPadOS tabs', () => {
		expect(isIosWebKitBrowserTab(iphoneSafari, false, 5)).toBe(true);
		expect(isIosWebKitBrowserTab(iphoneChrome, false, 5)).toBe(true);
		expect(isIosWebKitBrowserTab(ipadDesktopMode, false, 5)).toBe(true);
	});

	it('returns false for installed standalone PWAs, desktop macOS, and Android Chrome', () => {
		expect(isIosWebKitBrowserTab(iphoneSafari, true, 5)).toBe(false);
		expect(isIosWebKitBrowserTab(ipadDesktopMode, false, 0)).toBe(false);
		expect(isIosWebKitBrowserTab(androidChrome, false, 5)).toBe(false);
	});
});
