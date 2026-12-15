/** Local calendar day as `YYYY-MM-DD` (used as the key for daily stats/streak). */
export function todayKey(d: Date = new Date()): string {
	const year = d.getFullYear();
	const month = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	return `${year}-${month}-${day}`;
}

/** Whole days between two `YYYY-MM-DD` keys (b - a). */
export function daysBetween(a: string, b: string): number {
	const ms = Date.parse(`${b}T00:00:00`) - Date.parse(`${a}T00:00:00`);
	return Math.round(ms / 86_400_000);
}

/** Local calendar days from `now` until a `YYYY-MM-DD` target date (clamped at 0; null if invalid). */
export function daysUntilDate(dateKey: string | null, now: Date = new Date()): number | null {
	if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
	const diff = daysBetween(todayKey(now), dateKey);
	if (!Number.isFinite(diff)) return null;
	return Math.max(0, diff);
}

/** Last N calendar-day keys ending today (inclusive), oldest first. */
export function lastNDayKeys(n: number, from: Date = new Date()): string[] {
	const keys: string[] = [];
	for (let i = n - 1; i >= 0; i--) {
		const d = new Date(from);
		d.setDate(d.getDate() - i);
		keys.push(todayKey(d));
	}
	return keys;
}

/** Next N local calendar-day keys starting from `from` (inclusive), oldest first. */
export function nextNDayKeys(n: number, from: Date = new Date()): string[] {
	const keys: string[] = [];
	for (let i = 0; i < n; i++) {
		const d = new Date(from);
		d.setDate(d.getDate() + i);
		keys.push(todayKey(d));
	}
	return keys;
}
