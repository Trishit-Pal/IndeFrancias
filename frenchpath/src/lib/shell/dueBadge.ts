/** Formats the due-review count shown on the Review navigation badge. */
export function formatNavBadgeCount(count: number): string | null {
	if (!Number.isFinite(count) || count <= 0) return null;
	return count > 99 ? '99+' : String(Math.floor(count));
}
