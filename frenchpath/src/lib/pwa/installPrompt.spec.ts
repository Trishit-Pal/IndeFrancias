import { describe, it, expect } from 'vitest';
import { isIosSafari, resolveInstallMode } from './installPrompt';

describe('isIosSafari', () => {
	it('detects iPhone Safari', () => {
		const ua =
			'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
		expect(isIosSafari(ua, 5)).toBe(true);
	});

	it('detects iPadOS desktop-mode Safari via maxTouchPoints', () => {
		const ua =
			'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
		expect(isIosSafari(ua, 5)).toBe(true);
		expect(isIosSafari(ua, 0)).toBe(false);
	});

	it('excludes Chrome on iOS and Android Chrome', () => {
		const crios =
			'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/123.0.0.0 Mobile/15E148 Safari/604.1';
		const android =
			'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
		expect(isIosSafari(crios, 5)).toBe(false);
		expect(isIosSafari(android, 5)).toBe(false);
	});
});

describe('resolveInstallMode', () => {
	const base = {
		userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/124.0.0.0 Safari/537.36',
		maxTouchPoints: 5,
		standalone: false,
		nativeOrDesktop: false
	};

	it('returns prompt when deferred beforeinstallprompt is available', () => {
		expect(resolveInstallMode(base, true, false)).toBe('prompt');
	});

	it('returns none when standalone, native/desktop, or dismissed', () => {
		expect(resolveInstallMode({ ...base, standalone: true }, true, false)).toBe('none');
		expect(resolveInstallMode({ ...base, nativeOrDesktop: true }, true, false)).toBe('none');
		expect(resolveInstallMode(base, true, true)).toBe('none');
	});

	it('returns ios-manual on iOS Safari without deferred prompt', () => {
		const iosEnv = {
			...base,
			userAgent:
				'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
		};
		expect(resolveInstallMode(iosEnv, false, false)).toBe('ios-manual');
		expect(resolveInstallMode(iosEnv, false, true)).toBe('none');
	});
});
