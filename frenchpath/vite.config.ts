import { paraglideVitePlugin } from '@inlang/paraglide-js';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import { withPwa } from '@vite-pwa/sveltekit';
import svelteConfig from './svelte.config.js';
import { visualizer } from 'rollup-plugin-visualizer';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { deferredLessonPathsFromManifest } from './scripts/lib/deferredLessons.mjs';

const CLIENT_MANIFEST_PATH = path.resolve('.svelte-kit/output/client/.vite/manifest.json');
const CLIENT_OUT_DIR = path.resolve('.svelte-kit/output/client');

function readDeferredLessonPaths(): string[] {
	if (!existsSync(CLIENT_MANIFEST_PATH)) return [];
	const manifest = JSON.parse(readFileSync(CLIENT_MANIFEST_PATH, 'utf8')) as Record<
		string,
		{ file?: string }
	>;
	return deferredLessonPathsFromManifest(manifest);
}

function writeDeferredLessonFiles(paths: string[]): void {
	const json = JSON.stringify(paths) + '\n';
	mkdirSync(CLIENT_OUT_DIR, { recursive: true });
	writeFileSync(path.join(CLIENT_OUT_DIR, 'deferred-lessons.json'), json);
	const buildDir = path.resolve('build');
	if (existsSync(buildDir)) {
		writeFileSync(path.join(buildDir, 'deferred-lessons.json'), json);
	}
}

const DEFERRED_SW_PREFIX = 'self.__FP_DEFERRED_LESSONS__=';

function stripDeferredFromPrecache(swSource: string, deferredSet: Set<string>): string {
	// Workbox emits precache entries as `{url:"...",revision:...}` (backticks/single/double quotes).
	return swSource
		.replace(
			/\{url:[`"']([^`"']+)[`"'],revision:(?:null|[`"'][^`"']*[`"'])\},?/g,
			(match, rawUrl: string) => {
				const normalized = rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`;
				return deferredSet.has(normalized) ? '' : match;
			}
		)
		.replace(/,\s*\]/g, ']');
}

function injectDeferredLessonsIntoSw(): void {
	const deferred = readDeferredLessonPaths();
	const deferredSet = new Set(deferred);
	writeDeferredLessonFiles(deferred);
	for (const swPath of [
		path.resolve('.svelte-kit/output/client/sw.js'),
		path.resolve('build/sw.js')
	]) {
		if (!existsSync(swPath)) continue;
		const current = readFileSync(swPath, 'utf8');
		const stripped = current.startsWith(DEFERRED_SW_PREFIX)
			? current.slice(current.indexOf('\n') + 1)
			: current;
		const filtered = stripDeferredFromPrecache(stripped, deferredSet);
		writeFileSync(swPath, `${DEFERRED_SW_PREFIX}${JSON.stringify(deferred)};\n${filtered}`);
	}
}

// SvelteKit's plugin takes `kit` options flattened next to the Svelte ones (compilerOptions, …).
const { kit: kitOptions, ...svelteOptions } = svelteConfig;

/** Largest file the service worker precaches; bigger ones (the vosk ASR chunk) are skipped. */
const PRECACHE_MAX_FILE_BYTES = 2 * 1024 * 1024;

export default defineConfig(({ mode }) => ({
	build: {
		// Never inline fonts as data: URIs — the strict `default-src 'self'` CSP
		// blocks data: fonts. Emitting them as same-origin asset files keeps the
		// self-hosted webfonts CSP-compliant and offline-cacheable (the workbox
		// glob below precaches woff2).
		assetsInlineLimit: (filePath: string) =>
			/\.(woff2?|ttf|otf|eot)(\?.*)?$/i.test(filePath) ? false : undefined,
		rollupOptions: {
			output: {
				manualChunks(id) {
					const packMatch = id.match(/[/\\]content[/\\]packs[/\\]([^/\\]+)[/\\]([^/\\]+)\.json/);
					if (packMatch) return `lesson-${packMatch[1]}-${packMatch[2].replace('.json', '')}`;
					const practiceMatch = id.match(
						/[/\\]content[/\\](verbs|faux-amis|dialogues)[/\\]([^/\\]+)\.json$/
					);
					if (practiceMatch && practiceMatch[2] !== 'manifest') {
						return `practice-${practiceMatch[1]}-${practiceMatch[2]}`;
					}
					if (/[/\\]lib[/\\]audio[/\\]audioManifestData\.json$/.test(id)) {
						return 'audio-manifest-data';
					}
				}
			}
		}
	},
	plugins: [
		tailwindcss(),
		paraglideVitePlugin({
			project: './project.inlang',
			outdir: './src/lib/paraglide',
			// Real files on disk, the same layout `npm run i18n:compile` writes. Paraglide 3's
			// Vite default ('virtual-modules') makes messages.js re-export from `virtual:` ids
			// that only Vite resolves; Playwright loads e2e helpers that import app source in
			// plain Node and cannot collect a single test.
			outputStructure: 'message-modules',
			// Persist the chosen UI language locally (no locale in the URL — keeps
			// routing, the service worker and prerendering simple for this SPA).
			strategy: ['localStorage', 'preferredLanguage', 'baseLocale']
		}),
		// @vite-pwa/sveltekit 2: `withPwa` replaces `sveltekit()` + `SvelteKitPWA()`. It calls
		// sveltekit() itself and wraps the adapter so the service worker is built after it runs.
		// SvelteKit only takes options from one place, so svelte.config.js (still the single
		// source: svelte-check, eslint and headers.spec.ts read it) is passed through here, and
		// the build prints "svelte.config.js is ignored" for that reason.
		...withPwa(
			{ ...kitOptions, ...svelteOptions },
			{
				// 'prompt', never 'autoUpdate': an activating update must not reload the page on the
				// learner (lesson state is in memory). +layout.svelte shows UpdateToast instead.
				registerType: 'prompt',
				injectRegister: 'auto',
				// Precache adapter-static's SPA shell (svelte.config.js `fallback`) so the SW can serve
				// it for deep links like /learn/a1-unit-01 (the prerendered Home page would boot Home).
				kit: { adapterFallback: '200.html', spa: true },
				// vosk-browser (the WASM ASR engine, ~6MB) is only ever pulled in via a
				// dynamic import inside src/lib/speech/asr.ts, once a learner opts into
				// a speak exercise's model download. SvelteKit hashes client chunk
				// filenames (no [name] control), so it can't be glob-excluded from the
				// precache by path the way static/models/ is below — instead, files over
				// `maximumFileSizeToCacheInBytes` are left out of the precache manifest with a
				// build warning. Pinned at workbox's 2 MiB default on purpose: everything in the
				// app shell fits well under it, and the ~5.8 MB vosk ASR chunk must stay out.
				maximumFileSizeToCacheInBytes: PRECACHE_MAX_FILE_BYTES,
				// v2 fails the build on an oversized file unless told not to; skipping is what we want.
				throwMaximumFileSizeToCacheInBytes: false,
				manifest: {
					name: 'FrenchPath — Learn French',
					short_name: 'FrenchPath',
					description:
						'Offline-first French learning for Indian learners (A1–C1) with spaced repetition. No account needed.',
					lang: 'en',
					theme_color: '#f7f3ec',
					background_color: '#f7f3ec',
					display: 'standalone',
					orientation: 'any',
					start_url: '/',
					scope: '/',
					categories: ['education'],
					icons: [
						{ src: '/pwa-64x64.png', sizes: '64x64', type: 'image/png' },
						{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
						{ src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
						{
							src: '/maskable-icon-512x512.png',
							sizes: '512x512',
							type: 'image/png',
							purpose: 'maskable'
						},
						{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }
					]
				},
				generateSW: {
					// `wasm` so the FSRS optimizer (fsrs-browser, ~330 KB) also runs offline. No legacy
					// `woff`: @fontsource lists woff2 first and every supported browser takes it.
					globPatterns: ['client/**/*.{js,css,ico,png,svg,webp,woff2,wasm,json,html}'],
					// The Vosk ASR model (static/models/) is a same-origin opt-in download,
					// never part of the app-shell precache (privacy: web speech is opt-in).
					// version.json must also stay out of the precache — checkForUpdate()
					// needs a live network fetch to detect a newer deployment; a precached
					// copy would always compare equal to itself (see updates.ts).
					// Exclude unused font script subsets (Vietnamese/Cyrillic) and HTTP-only
					// social/crawler files so mobile 4G precache stays lean.
					globIgnores: [
						'**/models/**',
						'**/audio/**',
						'**/version.json',
						'**/deferred-lessons.*',
						'**/*-vietnamese-*',
						'**/*-cyrillic-*',
						'**/og-card.png',
						'**/sitemap.xml'
					],
					navigateFallback: '/200.html',
					// v1 turned this on by default; v2 does not. Without it, precache entries from a
					// previous deployment are never deleted from the learner's device.
					cleanupOutdatedCaches: true,
					// `?mode=` must not defeat the precache match for /review (else it gets the bare SPA shell);
					// keep workbox's defaults too.
					ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^mode$/],
					navigateFallbackDenylist: [/^\/manifest\.webmanifest$/],
					runtimeCaching: [
						{
							urlPattern: ({ url }) => url.pathname.startsWith('/audio/'),
							handler: 'CacheFirst',
							options: {
								cacheName: 'frenchpath-audio',
								expiration: { maxEntries: 3200, maxAgeSeconds: 60 * 60 * 24 * 90 },
								cacheableResponse: { statuses: [0, 200] }
							}
						},
						{
							urlPattern: ({ url }) => {
								const list = (globalThis as { __FP_DEFERRED_LESSONS__?: string[] })
									.__FP_DEFERRED_LESSONS__;
								return Array.isArray(list) && list.includes(url.pathname);
							},
							handler: 'CacheFirst',
							options: {
								cacheName: 'frenchpath-lessons',
								expiration: { maxEntries: 64, maxAgeSeconds: 60 * 60 * 24 * 180 },
								cacheableResponse: { statuses: [0, 200] }
							}
						},
						{
							urlPattern: ({ url }) => url.pathname.includes('/_app/immutable/chunks/'),
							handler: 'CacheFirst',
							options: {
								cacheName: 'frenchpath-chunks',
								expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 30 },
								cacheableResponse: { statuses: [0, 200] }
							}
						}
					]
				},
				devOptions: { enabled: false }
			}
		),
		{
			name: 'inject-deferred-lessons-sw',
			apply: 'build',
			closeBundle() {
				if (existsSync(path.resolve('build/sw.js')) && existsSync(CLIENT_MANIFEST_PATH)) {
					injectDeferredLessonsIntoSw();
				}
			}
		} satisfies Plugin,
		{
			// ponytail: `vite preview` serves .svelte-kit/output, but adapter-static writes 200.html
			// only into build/, so preview 404s the shell the SW precaches. Serve it the way real
			// static hosts do. Preview-only (e2e); never part of the shipped bundle.
			name: 'preview-spa-shell',
			configurePreviewServer(server) {
				server.middlewares.use('/200.html', (_req, res) => {
					res.setHeader('Content-Type', 'text/html; charset=utf-8');
					res.end(readFileSync('build/200.html'));
				});
			}
		} satisfies Plugin,
		{
			// e2e only: a browser decides "a new version is ready" by comparing sw.js byte for
			// byte. A request carrying the fp-e2e-sw-bump cookie gets the same worker plus one
			// comment line, so a single test context sees an update without a second build
			// (e2e/update-prompt.e2e.ts). Preview-only and VITE_E2E-only; never shipped.
			name: 'preview-e2e-sw-bump',
			configurePreviewServer(server) {
				if (process.env.VITE_E2E !== '1') return;
				server.middlewares.use('/sw.js', (req, res, next) => {
					if (!req.headers.cookie?.includes('fp-e2e-sw-bump=')) return next();
					res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
					res.setHeader('Cache-Control', 'no-store');
					res.end(readFileSync('build/sw.js', 'utf8') + '\n// e2e: bumped\n');
				});
			}
		} satisfies Plugin,
		mode === 'analyze' &&
			visualizer({
				filename: 'build/stats.html',
				gzipSize: true,
				open: false
			})
	].filter(Boolean),
	test: {
		expect: { requireAssertions: true },
		coverage: {
			provider: 'v8',
			include: ['src/lib/**/*.ts'],
			exclude: [
				'**/*.spec.ts',
				'src/lib/paraglide/**',
				'src/lib/**/*.svelte.ts',
				'src/lib/audio/tts.ts',
				'src/lib/pwa/persist.ts',
				'src/lib/db/index.ts'
			]
		},
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}'],
					setupFiles: ['./src/tests/setup.ts']
				}
			}
		]
	}
}));
