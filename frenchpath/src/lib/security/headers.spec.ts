import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../../..');

const REQUIRED_HEADERS = [
	'X-Content-Type-Options',
	'Referrer-Policy',
	'Permissions-Policy',
	'Cross-Origin-Opener-Policy',
	'Cross-Origin-Resource-Policy',
	'Strict-Transport-Security'
] as const;

type HeaderRule = { match: (path: string) => boolean; headers: Map<string, string> };

/** Every rule in vercel.json, in file order. `/(.*)` is the catch-all; other sources are literal paths or `/dir/(.*)`. */
function vercelRules(): HeaderRule[] {
	const raw = readFileSync(resolve(ROOT, 'vercel.json'), 'utf8');
	const config = JSON.parse(raw) as {
		headers?: { source: string; headers: { key: string; value: string }[] }[];
	};
	return (config.headers ?? []).map((entry) => ({
		match: (path) => {
			// Match Vercel path-to-regexp segments: escape literal dots outside (...) groups.
			const pattern = entry.source.replace(/\([^)]*\)|\./g, (m) => (m === '.' ? '\\.' : m));
			return new RegExp(`^${pattern}$`).test(path);
		},
		headers: new Map(entry.headers.map((h) => [h.key, h.value]))
	}));
}

/** Every block in static/_headers: a path line followed by indented `Key: value` lines. */
function netlifyRules(): HeaderRule[] {
	const raw = readFileSync(resolve(ROOT, 'static/_headers'), 'utf8');
	const rules: HeaderRule[] = [];
	for (const line of raw.split(/\r?\n/)) {
		if (!line.trim() || line.trim().startsWith('#')) continue;
		if (!/^\s/.test(line)) {
			const pattern = line.trim();
			const regexSrc = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
			const matcher = new RegExp(`^${regexSrc}$`);
			rules.push({
				match: (path) => matcher.test(path),
				headers: new Map()
			});
			continue;
		}
		const idx = line.indexOf(':');
		if (idx === -1) continue;
		rules.at(-1)?.headers.set(line.slice(0, idx).trim(), line.slice(idx + 1).trim());
	}
	return rules;
}

/** The headers a host sends for `path`: later matching rules win a key clash (Vercel's behaviour). */
function headersFor(rules: HeaderRule[], path: string): Map<string, string> {
	const merged = new Map<string, string>();
	for (const rule of rules) {
		if (!rule.match(path)) continue;
		for (const [k, v] of rule.headers) merged.set(k, v);
	}
	return merged;
}

const parseVercelHeaders = () => headersFor(vercelRules(), '/');
const parseNetlifyHeaders = () => headersFor(netlifyRules(), '/');

/** Directives of one CSP string, keyed by name. */
function directivesOf(csp: string | undefined): Map<string, string> {
	const map = new Map<string, string>();
	for (const part of (csp ?? '').split(';')) {
		const [name, ...rest] = part.trim().split(/\s+/).filter(Boolean);
		if (name) map.set(name, rest.join(' '));
	}
	return map;
}

function assertSecurityHeaders(map: Map<string, string>, label: string): void {
	for (const key of REQUIRED_HEADERS) {
		expect(map.has(key), `${label} missing ${key}`).toBe(true);
	}
	expect(map.get('X-Content-Type-Options')).toBe('nosniff');
	expect(map.get('Permissions-Policy')).toMatch(/microphone=\(self\)/);
	expect(map.get('Strict-Transport-Security')).toMatch(/max-age=/);
	expect(map.get('X-Frame-Options'), `${label} X-Frame-Options`).toBe('DENY');
}

describe('security headers', () => {
	it('vercel.json defines required headers on all routes', () => {
		assertSecurityHeaders(parseVercelHeaders(), 'vercel.json');
	});

	it('static/_headers defines the same required headers', () => {
		assertSecurityHeaders(parseNetlifyHeaders(), 'static/_headers');
	});

	// HTML routes must NOT carry a bare default-src/script-src at the HTTP layer: SvelteKit emits a
	// per-page <meta> CSP with script hashes, and two policies intersect, so a second script-src
	// would block hydration. The HTTP layer covers everything else.
	const HTTP_BASELINE: Record<string, string> = {
		'object-src': "'none'",
		'base-uri': "'self'",
		'frame-ancestors': "'none'",
		'frame-src': "'none'",
		'form-action': "'self'",
		'connect-src': "'self' blob:",
		'img-src': "'self' data:",
		'media-src': "'self' blob:",
		'worker-src': "'self' blob:",
		'manifest-src': "'self'",
		'style-src': "'self' 'unsafe-inline'"
	};

	const hosts = [
		['vercel.json', vercelRules()],
		['static/_headers', netlifyRules()]
	] as const;

	for (const [label, rules] of hosts) {
		for (const path of ['/', '/learn/a1-unit-01', '/og-card.png']) {
			it(`${label} sends the HTTP CSP baseline on ${path}`, () => {
				const csp = directivesOf(headersFor(rules, path).get('Content-Security-Policy'));
				for (const [name, value] of Object.entries(HTTP_BASELINE)) {
					expect(csp.get(name), `${label} ${path} ${name}`).toBe(value);
				}
				expect(csp.has('upgrade-insecure-requests'), `${label} ${path} upgrade`).toBe(true);
				expect(csp.has('default-src'), `${label} ${path} default-src`).toBe(false);
				expect(csp.has('script-src'), `${label} ${path} script-src`).toBe(false);
			});
		}

		it(`${label} locks /icon.svg down to default-src 'none'`, () => {
			const headers = headersFor(rules, '/icon.svg');
			const csp = directivesOf(headers.get('Content-Security-Policy'));
			expect(csp.get('default-src')).toBe("'none'");
			expect(csp.get('style-src')).toBe("'unsafe-inline'");
			expect(csp.get('frame-ancestors')).toBe("'none'");
			expect(csp.has('script-src')).toBe(false);
			// The path rule must not drop the other security headers.
			expect(headers.get('X-Content-Type-Options')).toBe('nosniff');
			expect(headers.get('X-Frame-Options')).toBe('DENY');
		});
	}

	it('both hosts publish the same CSP on every checked path', () => {
		for (const path of ['/', '/og-card.png', '/icon.svg']) {
			expect(
				headersFor(vercelRules(), path).get('Content-Security-Policy'),
				`CSP drift on ${path}`
			).toBe(headersFor(netlifyRules(), path).get('Content-Security-Policy'));
		}
	});

	it('both hosts publish identical CORP and Cache-Control rules for static and immutable assets', () => {
		const expectedCache: [string, string][] = [
			['/_app/immutable/chunks/app.js', 'public, max-age=31536000, immutable'],
			['/audio/f_0123456789abcdef.mp3', 'public, max-age=31536000, immutable'],
			['/models/vosk-model-small-fr-0.22.zip', 'public, max-age=31536000, immutable'],
			['/workbox-8ff3b771.js', 'public, max-age=31536000, immutable'],
			['/theme-init.js', 'public, max-age=3600, stale-while-revalidate=86400'],
			['/og-card.png', 'public, max-age=86400, stale-while-revalidate=604800'],
			['/icon.svg', 'public, max-age=86400, stale-while-revalidate=604800'],
			['/pwa-192x192.png', 'public, max-age=86400, stale-while-revalidate=604800'],
			['/apple-touch-icon-180x180.png', 'public, max-age=86400, stale-while-revalidate=604800'],
			['/maskable-icon-512x512.png', 'public, max-age=86400, stale-while-revalidate=604800']
		];
		for (const [label, rules] of hosts) {
			expect(
				headersFor(rules, '/og-card.png').get('Cross-Origin-Resource-Policy'),
				`${label} /og-card.png CORP`
			).toBe('cross-origin');
			expect(headersFor(rules, '/').get('Cross-Origin-Resource-Policy'), `${label} / CORP`).toBe(
				'same-origin'
			);
			for (const [path, cc] of expectedCache) {
				expect(headersFor(rules, path).get('Cache-Control'), `${label} ${path} Cache-Control`).toBe(
					cc
				);
			}
			for (const dynamicPath of ['/', '/sw.js', '/version.json', '/manifest.webmanifest']) {
				expect(
					headersFor(rules, dynamicPath).has('Cache-Control'),
					`${label} ${dynamicPath} must keep default revalidate`
				).toBe(false);
			}
		}
	});

	// Missing hashed chunks / audio / speaking-pack models must 404, not get the 200.html shell with a 200 (which the
	// immutable header and the SW CacheFirst caches would then pin as "JS"/"audio").
	// Approximates Vercel's path-to-regexp matcher: a bare regex group, anchored at both ends.
	it('vercel.json SPA rewrite covers navigations but not asset paths', () => {
		const config = JSON.parse(readFileSync(resolve(ROOT, 'vercel.json'), 'utf8')) as {
			rewrites: { source: string; destination: string }[];
		};
		const [rewrite] = config.rewrites;
		expect(rewrite.destination).toBe('/200');
		const matches = (path: string): boolean => new RegExp(`^${rewrite.source}$`).test(path);
		expect(matches('/learn/a1-unit-01')).toBe(true);
		expect(matches('/checkpoint/a1-g1')).toBe(true);
		expect(matches('/does-not-exist')).toBe(true);
		expect(matches('/_app/immutable/chunks/x.js')).toBe(false);
		expect(matches('/audio/x.mp3')).toBe(false);
		expect(matches('/models/x.zip')).toBe(false);
		expect(matches('/workbox-8ff3b771.js')).toBe(false);
		expect(matches('/sw.js')).toBe(false);
		expect(matches('/version.json')).toBe(false);
		expect(matches('/deferred-lessons.json')).toBe(false);
		expect(matches('/manifest.webmanifest')).toBe(false);
	});

	// The CSP is authored in two independent places — the web shell
	// (svelte.config.js, injected into the document) and the Tauri desktop
	// shell (tauri.conf.json). These tests assert both carry the identical
	// hardened directive set so the two can never silently drift apart.
	const REQUIRED_CSP: Record<string, string[]> = {
		'default-src': ["'self'"],
		// unsafe-eval needed for vosk-browser's Emscripten WASM runtime (new
		// Function() during its own startup) — approved by project owner, see
		// .superpowers/sdd/task-10-csp-fix-report.md / task-10-csp-unsafe-eval-report.md.
		'script-src': ["'self'", "'unsafe-eval'"],
		'style-src': ["'self'", "'unsafe-inline'"],
		'img-src': ["'self'", 'data:'],
		// blob: = in-memory recording playback (invariant 4 amendment c); same-origin data only.
		'media-src': ["'self'", 'blob:'],
		'object-src': ["'none'"],
		'base-uri': ["'self'"],
		'frame-ancestors': ["'none'"],
		// No iframes or form posts anywhere; neither falls back to default-src.
		'frame-src': ["'none'"],
		'form-action': ["'self'"],
		// blob: needed for vosk-browser (Task 10 ASR), which spawns its worker
		// from a blob: URL rather than a same-origin module URL.
		'worker-src': ["'self'", 'blob:'],
		'manifest-src': ["'self'"]
	};

	// SvelteKit quotes these keyword source tokens when it serializes the CSP;
	// schemes (data:, ipc:) and hosts are left bare. Normalize both sources to
	// the same quoted form before comparing.
	const CSP_KEYWORDS = new Set(['self', 'none', 'unsafe-inline', 'unsafe-eval', 'strict-dynamic']);
	const quote = (token: string): string => (CSP_KEYWORDS.has(token) ? `'${token}'` : token);

	function parseCspString(csp: string): Map<string, Set<string>> {
		const map = new Map<string, Set<string>>();
		for (const part of csp.split(';')) {
			const [name, ...sources] = part.trim().split(/\s+/).filter(Boolean);
			if (name) map.set(name, new Set(sources));
		}
		return map;
	}

	async function webCsp(): Promise<Map<string, Set<string>>> {
		const { default: config } = await import('../../../svelte.config.js');
		const directives = (config.kit?.csp?.directives ?? {}) as Record<string, string[]>;
		const map = new Map<string, Set<string>>();
		for (const [name, arr] of Object.entries(directives)) {
			map.set(name, new Set(arr.map(quote)));
		}
		return map;
	}

	function tauriCsp(): Map<string, Set<string>> {
		const raw = readFileSync(resolve(ROOT, 'src-tauri/tauri.conf.json'), 'utf8');
		const config = JSON.parse(raw) as { app?: { security?: { csp?: string } } };
		return parseCspString(config.app?.security?.csp ?? '');
	}

	function assertRequiredDirectives(csp: Map<string, Set<string>>, label: string): void {
		for (const [name, tokens] of Object.entries(REQUIRED_CSP)) {
			expect(csp.has(name), `${label} missing ${name}`).toBe(true);
			expect([...(csp.get(name) ?? [])].sort(), `${label} ${name} mismatch`).toEqual(
				[...tokens].sort()
			);
		}
	}

	it('web CSP (svelte.config.js) carries the hardened directive set', async () => {
		const csp = await webCsp();
		assertRequiredDirectives(csp, 'svelte.config.js');
		// Web shell: self + blob: only (amendment c: speaking-pack read inside the vosk blob: worker).
		// No external origin.
		expect([...(csp.get('connect-src') ?? [])].sort()).toEqual(["'self'", 'blob:'].sort());
	});

	it('desktop CSP (tauri.conf.json) matches the web directives', () => {
		const csp = tauriCsp();
		assertRequiredDirectives(csp, 'tauri.conf.json');
		// The one intentional delta: Tauri's IPC channel. No other network origin.
		expect([...(csp.get('connect-src') ?? [])].sort()).toEqual(
			["'self'", 'blob:', 'http://ipc.localhost', 'ipc:'].sort()
		);
	});
});
