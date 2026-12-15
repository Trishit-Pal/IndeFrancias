// Pure PWA install-eligibility helpers (Chromium beforeinstallprompt + iOS Safari manual guide).

export const INSTALL_DISMISSED_KEY = 'fp-install-dismissed';

export interface InstallEnv {
	userAgent: string;
	maxTouchPoints: number;
	standalone: boolean;
	nativeOrDesktop: boolean;
}

/**
 * True on iOS / iPadOS Safari (not Chrome/Firefox/Edge on iOS, which use CriOS/FxiOS/EdgiOS
 * and cannot add to home screen directly the same way, though Safari is the primary A2HS path).
 */
export function isIosSafari(userAgent: string, maxTouchPoints = 0): boolean {
	const isIosDevice =
		/iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1);
	if (!isIosDevice) return false;
	if (/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(userAgent)) return false;
	return /Safari/i.test(userAgent);
}

export type InstallMode = 'none' | 'prompt' | 'ios-manual';

export function resolveInstallMode(
	env: InstallEnv,
	hasDeferredPrompt: boolean,
	dismissed: boolean
): InstallMode {
	if (env.nativeOrDesktop || env.standalone || dismissed) return 'none';
	if (hasDeferredPrompt) return 'prompt';
	if (isIosSafari(env.userAgent, env.maxTouchPoints)) return 'ios-manual';
	return 'none';
}

export function readInstallDismissed(): boolean {
	try {
		return (
			typeof localStorage !== 'undefined' && localStorage.getItem(INSTALL_DISMISSED_KEY) === '1'
		);
	} catch {
		return false;
	}
}

export function writeInstallDismissed(): void {
	try {
		if (typeof localStorage !== 'undefined') {
			localStorage.setItem(INSTALL_DISMISSED_KEY, '1');
		}
	} catch {
		// Private mode or restricted storage — dismiss stays in memory for this session.
	}
}
