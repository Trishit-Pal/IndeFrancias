import type { Settings } from '$lib/db/schema';
import * as m from '$lib/paraglide/messages';

// Per-device convenience (not learner data), so it lives outside IndexedDB and backups.
const LAST_NOTIFIED_KEY = 'frenchpath:lastRevisionNotifiedDay';

/** Whether a revision reminder should fire: at most one per local calendar day. */
export function shouldNotify(
	dueCount: number,
	settings: Settings,
	lastNotifiedDay: string | null,
	today: string
): boolean {
	return (settings.revisionNotifications ?? false) && dueCount > 0 && lastNotifiedDay !== today;
}

export function readLastNotifiedDay(): string | null {
	try {
		return localStorage.getItem(LAST_NOTIFIED_KEY);
	} catch {
		return null; // private mode can throw; worst case is one extra reminder
	}
}

export function writeLastNotifiedDay(day: string): void {
	try {
		localStorage.setItem(LAST_NOTIFIED_KEY, day);
	} catch {
		// ponytail: unwritable storage means the once-a-day cap degrades to once per visibility change
	}
}

/**
 * Shows a web notification; resolves whether one was shown. Prefers the service worker
 * registration: Chrome for Android throws "Illegal constructor" on `new Notification`.
 * Never throws, so a caller's `void` call can't reach the global error banner.
 */
export async function showLocalNotification(
	title: string,
	options: NotificationOptions
): Promise<boolean> {
	try {
		const registration = await globalThis.navigator?.serviceWorker?.getRegistration();
		if (registration) {
			await registration.showNotification(title, options);
			return true;
		}
	} catch {
		// No active worker (or no SW support): try the page-level constructor.
	}
	try {
		new Notification(title, options);
		return true;
	} catch {
		return false;
	}
}

export function revisionNotificationBody(dueCount: number): string {
	return dueCount === 1
		? m.revision_notify_body_one()
		: m.revision_notify_body_many({ count: String(dueCount) });
}
