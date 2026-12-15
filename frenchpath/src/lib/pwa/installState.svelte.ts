import { isDesktopPlatform, isNativePlatform } from '$lib/platform';
import { logDevError } from '$lib/platform/logger';
import {
	readInstallDismissed,
	resolveInstallMode,
	writeInstallDismissed,
	type InstallMode
} from './installPrompt';

interface BeforeInstallPromptEvent extends Event {
	prompt: () => Promise<void>;
	userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;

function isStandalone(): boolean {
	if (typeof window === 'undefined') return false;
	const nav = navigator as Navigator & { standalone?: boolean };
	return (
		Boolean(nav.standalone) || window.matchMedia?.('(display-mode: standalone)').matches === true
	);
}

function currentEnv() {
	return {
		userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
		maxTouchPoints: typeof navigator !== 'undefined' ? (navigator.maxTouchPoints ?? 0) : 0,
		standalone: isStandalone(),
		nativeOrDesktop: isNativePlatform() || isDesktopPlatform()
	};
}

class InstallState {
	mode = $state<InstallMode>('none');
	/** Available for manual Settings trigger even after Home banner dismissal. */
	canPromptInSettings = $state<InstallMode>('none');
	installing = $state(false);
	private dismissed = false;

	refresh(): void {
		const env = currentEnv();
		this.mode = resolveInstallMode(env, deferredPrompt !== null, this.dismissed);
		this.canPromptInSettings = resolveInstallMode(env, deferredPrompt !== null, false);
	}

	init(): () => void {
		if (typeof window === 'undefined') return () => undefined;
		this.dismissed = readInstallDismissed();
		this.refresh();

		const onBeforeInstall = (event: Event) => {
			event.preventDefault();
			deferredPrompt = event as BeforeInstallPromptEvent;
			this.refresh();
		};
		const onInstalled = () => {
			deferredPrompt = null;
			this.dismissed = true;
			this.refresh();
		};
		window.addEventListener('beforeinstallprompt', onBeforeInstall);
		window.addEventListener('appinstalled', onInstalled);
		return () => {
			window.removeEventListener('beforeinstallprompt', onBeforeInstall);
			window.removeEventListener('appinstalled', onInstalled);
		};
	}

	async promptInstall(): Promise<boolean> {
		if (!deferredPrompt || this.installing) return false;
		this.installing = true;
		try {
			await deferredPrompt.prompt();
			const { outcome } = await deferredPrompt.userChoice;
			deferredPrompt = null;
			if (outcome === 'accepted') {
				this.dismissed = true;
			}
			this.refresh();
			return outcome === 'accepted';
		} catch (error) {
			logDevError('install', 'prompt failed', error);
			return false;
		} finally {
			this.installing = false;
		}
	}

	dismiss(): void {
		this.dismissed = true;
		writeInstallDismissed();
		this.refresh();
	}
}

export const installState = new InstallState();
