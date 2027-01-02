import { countDue } from '$lib/srs/queue';

/** Shared app-shell chrome state: nav visibility, active drill update hold, and live Review due count. */
export const shellChrome = $state({
	hideNav: false,
	holdUpdateForActiveDrill: false,
	dueCount: 0
});

/** Refreshes the due-review badge count quietly (never raises the global error banner). */
export async function refreshDueCount(): Promise<number> {
	try {
		const count = await countDue();
		shellChrome.dueCount = count;
		return count;
	} catch {
		return shellChrome.dueCount;
	}
}
