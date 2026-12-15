// Dev-only diagnostic logger matching hooks.client.ts:
// production logs nothing so internal stack traces never leak to the console,
// while dev/QA runs emit greppable `[scope] event` markers at caught boundaries.

function isDevRuntime(): boolean {
	return Boolean(import.meta.env?.DEV);
}

export function logDevError(
	scope: string,
	event: string,
	error?: unknown,
	isDev: boolean = isDevRuntime()
): void {
	if (!isDev) return;
	if (error !== undefined) {
		console.error(`[${scope}] ${event}`, error);
	} else {
		console.error(`[${scope}] ${event}`);
	}
}

export function logDevWarn(
	scope: string,
	event: string,
	detail?: string,
	isDev: boolean = isDevRuntime()
): void {
	if (!isDev) return;
	if (detail !== undefined) {
		console.warn(`[${scope}] ${event}: ${detail}`);
	} else {
		console.warn(`[${scope}] ${event}`);
	}
}
