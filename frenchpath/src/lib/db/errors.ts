// Classifies browser storage errors (QuotaExceededError, private/restricted IndexedDB)
// so the UI can surface actionable recovery steps instead of a generic error banner.

function readErrorChain(error: unknown): { name: string; message: string }[] {
	const out: { name: string; message: string }[] = [];
	const seen = new Set<unknown>();
	let cur: unknown = error;
	while (cur && typeof cur === 'object' && !seen.has(cur)) {
		seen.add(cur);
		const rec = cur as { name?: unknown; message?: unknown; cause?: unknown };
		out.push({
			name: typeof rec.name === 'string' ? rec.name : '',
			message: typeof rec.message === 'string' ? rec.message : ''
		});
		cur = rec.cause;
	}
	return out;
}

/** True when a write failed because the browser origin ran out of storage quota. */
export function isStorageQuotaError(error: unknown): boolean {
	for (const { name, message } of readErrorChain(error)) {
		if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') return true;
		if (/quota\s*(has been\s*)?exceeded/i.test(message)) return true;
	}
	return false;
}

/**
 * True when IndexedDB cannot be opened in this browser context (private/incognito
 * restriction, disabled cookies/storage, or missing indexedDB global).
 */
export function isStorageUnavailableError(error: unknown): boolean {
	for (const { name, message } of readErrorChain(error)) {
		if (name === 'SecurityError' || name === 'InvalidStateError') return true;
		if (
			name === 'UnknownError' &&
			/backing store|internal error|indexeddb|private|storage/i.test(message)
		) {
			return true;
		}
		if (/indexeddb is not available/i.test(message)) return true;
	}
	return false;
}
