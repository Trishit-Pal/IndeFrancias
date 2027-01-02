// Support feedback links and strictly non-PII diagnostics builder for Settings -> About.
// Zero learner content, zero lesson IDs, zero search queries, and zero credentials ever appear.
import { DB_VERSION } from '$lib/db/schema';
import { isIosWebKitBrowserTab, isPersisted } from '$lib/pwa/persist';

export const GITHUB_ISSUES_URL = 'https://github.com/Trishit-Pal/IndeFrancias/issues';

/**
 * Validates an optional public no-account feedback form URL (e.g. Tally or Google Form)
 * supplied via `VITE_PUBLIC_FEEDBACK_FORM_URL`. Only `https:` URLs are accepted.
 */
export function resolvePublicFeedbackUrl(raw: string | null | undefined): string | null {
	const trimmed = raw?.trim();
	if (!trimmed) return null;
	try {
		const url = new URL(trimmed);
		if (url.protocol !== 'https:' || url.username || url.password) return null;
		return url.toString();
	} catch {
		return null;
	}
}

export const PUBLIC_FEEDBACK_FORM_URL: string | null = resolvePublicFeedbackUrl(
	import.meta.env?.VITE_PUBLIC_FEEDBACK_FORM_URL
);

export interface DiagnosticSummary {
	appVersion: string;
	dbVersion: number;
	uiLanguage: string;
	online: boolean;
	swControlled: boolean;
	storagePersisted: boolean;
	iosBrowserTab: boolean;
	viewport: string;
}

export interface DiagnosticInput {
	appVersion: string;
	dbVersion?: number;
	uiLanguage: string;
	online: boolean;
	swControlled: boolean;
	storagePersisted: boolean;
	iosBrowserTab: boolean;
	viewportWidth: number;
	viewportHeight: number;
}

/** Projects strictly allowlisted technical fields; arbitrary extra properties are never copied. */
export function buildDiagnosticSummary(input: DiagnosticInput): DiagnosticSummary {
	const width = Number.isFinite(input.viewportWidth)
		? Math.max(0, Math.round(input.viewportWidth))
		: 0;
	const height = Number.isFinite(input.viewportHeight)
		? Math.max(0, Math.round(input.viewportHeight))
		: 0;
	return {
		appVersion: String(input.appVersion).slice(0, 64),
		dbVersion: Number.isInteger(input.dbVersion) ? Number(input.dbVersion) : DB_VERSION,
		uiLanguage: String(input.uiLanguage).slice(0, 16),
		online: Boolean(input.online),
		swControlled: Boolean(input.swControlled),
		storagePersisted: Boolean(input.storagePersisted),
		iosBrowserTab: Boolean(input.iosBrowserTab),
		viewport: `${width}x${height}`
	};
}

export function formatDiagnosticReport(summary: DiagnosticSummary): string {
	return [
		`FrenchPath diagnostics (no personal data)`,
		`appVersion: ${summary.appVersion}`,
		`dbVersion: ${summary.dbVersion}`,
		`uiLanguage: ${summary.uiLanguage}`,
		`online: ${summary.online}`,
		`swControlled: ${summary.swControlled}`,
		`storagePersisted: ${summary.storagePersisted}`,
		`iosBrowserTab: ${summary.iosBrowserTab}`,
		`viewport: ${summary.viewport}`
	].join('\n');
}

export async function collectBrowserDiagnostics(
	appVersion: string,
	uiLanguage: string
): Promise<DiagnosticSummary> {
	const storagePersisted = await isPersisted().catch(() => false);
	return buildDiagnosticSummary({
		appVersion,
		dbVersion: DB_VERSION,
		uiLanguage,
		online: typeof navigator !== 'undefined' ? navigator.onLine : false,
		swControlled: typeof navigator !== 'undefined' && Boolean(navigator.serviceWorker?.controller),
		storagePersisted,
		iosBrowserTab: isIosWebKitBrowserTab(),
		viewportWidth: typeof window !== 'undefined' ? window.innerWidth : 0,
		viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 0
	});
}
