// Evaluates `npm audit --json` across the full dependency tree (including
// browser-bundled packages in devDependencies like svelte, @inlang/paraglide-js,
// and @vite-pwa/sveltekit). Fails on any high/critical advisory except a
// mechanically verified static-SPA allowlist.

export const BLOCKING_SEVERITIES = new Set(['high', 'critical']);

/**
 * @typedef {{
 *   url?: string;
 *   severity?: string;
 *   title?: string;
 * }} AuditViaObject
 *
 * @typedef {{
 *   severity?: string;
 *   via?: Array<string | AuditViaObject>;
 * }} AuditVulnerabilityEntry
 *
 * @typedef {{
 *   vulnerabilities?: Record<string, AuditVulnerabilityEntry>;
 * }} AuditReport
 *
 * @typedef {{
 *   packageName: string;
 *   severity: string;
 *   ghsa: string;
 *   title: string;
 *   url: string;
 * }} BlockingAdvisoryFinding
 */

/**
 * Narrowly-scoped, server-only advisories that cannot fire in a static SPA
 * (no server routes, no remote functions). Removing the static-SPA invariant
 * immediately invalidates these entries.
 */
export const STATIC_SPA_ALLOWLIST = new Map([
	[
		'GHSA-3R8G-JCQQ-3P5J',
		{
			packageName: '@sveltejs/kit',
			reason:
				'Server-only remote functions `form` parser DoS; FrenchPath ships a static SPA with zero server routes or remote functions (SvelteKit 3 migration tracked in dependabot.yml).'
		}
	]
]);

const GHSA_RE = /GHSA-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}/i;

/**
 * @param {unknown} url
 * @returns {string | null}
 */
export function extractGhsaId(url) {
	if (typeof url !== 'string') return null;
	const match = url.match(GHSA_RE);
	return match ? match[0].toUpperCase() : null;
}

/**
 * Evaluates an `npm audit --json` report.
 * Returns blocking findings (empty array = clean).
 *
 * @param {AuditReport} auditReport
 * @param {{ hasServerSurface?: boolean }} [options]
 * @returns {BlockingAdvisoryFinding[]}
 */
export function findBlockingAdvisories(auditReport, options = {}) {
	const hasServerSurface = Boolean(options.hasServerSurface);
	const vulns = auditReport?.vulnerabilities;
	if (!vulns || typeof vulns !== 'object') {
		throw new Error('Invalid npm audit JSON: missing vulnerabilities object.');
	}

	/** @type {BlockingAdvisoryFinding[]} */
	const findings = [];

	for (const [pkgName, entry] of Object.entries(vulns)) {
		if (!entry || typeof entry !== 'object') continue;
		const via = Array.isArray(entry.via) ? entry.via : [];
		let sawDirectBlocking = false;

		for (const item of via) {
			if (!item || typeof item !== 'object') continue;
			if (!item.severity || !BLOCKING_SEVERITIES.has(item.severity)) continue;
			sawDirectBlocking = true;

			const ghsa = extractGhsaId(item.url);
			const allowed = ghsa ? STATIC_SPA_ALLOWLIST.get(ghsa) : undefined;
			if (allowed && allowed.packageName === pkgName && !hasServerSurface) {
				continue;
			}

			findings.push({
				packageName: pkgName,
				severity: item.severity,
				ghsa: ghsa ?? 'UNKNOWN',
				title: item.title ?? 'Untitled advisory',
				url: item.url ?? ''
			});
		}

		// Fail closed if npm flags a package high/critical with no direct advisory
		// and none of its string `via` targets exist in the report.
		if (!sawDirectBlocking && entry.severity && BLOCKING_SEVERITIES.has(entry.severity)) {
			const stringTargets = via.filter((v) => typeof v === 'string');
			const allTargetsKnown =
				stringTargets.length > 0 && stringTargets.every((target) => Object.hasOwn(vulns, target));
			if (!allTargetsKnown) {
				findings.push({
					packageName: pkgName,
					severity: entry.severity,
					ghsa: 'UNRESOLVED',
					title: 'Unresolved high/critical transitive vulnerability',
					url: ''
				});
			}
		}
	}

	return findings;
}

// Static-SPA prerender uses hooks.server.ts only for Paraglide HTML lang/dir substitution;
// server endpoints, form actions (+page.server / +layout.server), remote functions
// (*.remote.*), and edge/auth middleware (`middleware.*` / `proxy.*`) expose runtime
// request handlers and invalidate the static-SPA allowlist.
const SERVER_FILE_RE =
	/(?:^|[/\\])(?:\+server|\+page\.server|\+layout\.server|middleware|proxy)\.[jt]s$|\.remote\.[jt]s$/;

/**
 * Returns any server-side SvelteKit files that invalidate the static-SPA allowlist.
 *
 * @param {string[]} relativePaths
 * @returns {string[]}
 */
export function findServerSurfaceFiles(relativePaths) {
	return relativePaths.filter((p) => SERVER_FILE_RE.test(p));
}
