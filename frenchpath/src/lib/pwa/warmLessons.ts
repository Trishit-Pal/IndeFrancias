// Lazily warms deferred B1–C1 lesson chunks into Cache Storage after idle so
// first-visit 4G precache stays lean while all 58 units remain available offline.
const LESSONS_CACHE = 'frenchpath-lessons';

interface ConnectionInfo {
	saveData?: boolean;
}

function shouldWarm(): boolean {
	if (typeof navigator === 'undefined' || typeof caches === 'undefined') return false;
	if (navigator.onLine === false) return false;
	const conn = (navigator as Navigator & { connection?: ConnectionInfo }).connection;
	return !conn?.saveData;
}

export async function warmDeferredLessons(): Promise<void> {
	if (!shouldWarm()) return;
	try {
		const res = await fetch('/deferred-lessons.json', { cache: 'no-cache' });
		if (!res.ok) return;
		const urls = (await res.json()) as unknown;
		if (!Array.isArray(urls) || urls.length === 0) return;

		const cache = await caches.open(LESSONS_CACHE);
		const missing: string[] = [];
		for (const raw of urls) {
			if (typeof raw !== 'string' || !raw.startsWith('/_app/immutable/')) continue;
			if (!(await cache.match(raw))) missing.push(raw);
		}
		if (missing.length === 0) return;
		// Best-effort individual adds so one flaky chunk never aborts the rest.
		await Promise.allSettled(missing.map((url) => cache.add(url)));
	} catch {
		// Offline warming is an enhancement; on-demand lesson navigation still works.
	}
}
