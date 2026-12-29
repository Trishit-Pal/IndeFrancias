# FrenchPath v1.0.0-beta.2 — Adversarial, CDN Caching & Service Architecture Review

**Target:** `https://frenchpath.vercel.app` (`main` at `a4316de`, `v1.0.0-beta.2`)  
**Scope:** Read-only empirical audit across live Vercel CDN responses, Workbox Service Worker caching, and client-side IndexedDB / `localStorage` service architecture.  
**Observability note:** Vercel account integration was not connected during this probe, so historical Edge hit-rate / bandwidth metrics were not queried. Every finding below is backed by direct live HTTP probes against `https://frenchpath.vercel.app` and exact source verification.

---

## Summary of Findings

| ID | Severity | Domain | Finding |
|---|---|---|---|
| **F1** | **Critical** | Adversarial / Updates | `compareVersions()` returns `-1` for all prerelease/GA transitions from `1.0.0-beta.2` (`1.0.0-beta.3`, `1.0.0-rc.1`, `1.0.0`, `1.0.1`) |
| **F2** | **High** | Service Architecture | `importBackup()` (and fresh-device `importSyncMerge()`) never syncs `localStorage` mirrors (`PARAGLIDE_LOCALE`, `frenchpath:theme`, `fp-onb-done`), silently dropping restored `uiLanguage` |
| **F3** | **Medium** | CDN / Security Headers | `Cross-Origin-Resource-Policy: same-origin` on `/og-card.png` blocks cross-origin browser-rendered link previews |
| **F4** | **Medium** | CDN Caching | Versioned 42 MB ASR model, hashed `workbox-*.js`, render-blocking `/theme-init.js`, and icons all fall back to `public, max-age=0, must-revalidate` |
| **F5** | **Medium** | Service Architecture | Split read-modify-write transactions on failed checkpoint attempts (`checkpoint.ts`) and `settings` arrays (`confidenceSnapshots`, `celebratedMilestones`) |
| **F6** | **Optional** | CDN / Service Worker | `frenchpath-chunks` runtime cache (`maxEntries: 100`, `365d`) is never pruned on deploy and can accumulate old 5.6 MB `vosk-browser` chunks |
| **F7** | **Optional** | CDN / Service Worker | `cleanUrls: true` causes `/200.html` precaching to pay an uncached `308` redirect hop on every SW install/update (verified non-breaking via Workbox's redirected-response copy plugin) |

---

## Live CDN Probe Evidence (`https://frenchpath.vercel.app`)

| Path | Status | `x-vercel-cache` | `cache-control` | `cross-origin-resource-policy` | Notes |
|---|---|---|---|---|---|
| `/` | `200` | `HIT` (age `135s`) | `public, max-age=0, must-revalidate` | `same-origin` | Brotli (`br`), expected for HTML |
| `/sw.js` | `200` | `HIT` (age `159s`) | `public, max-age=0, must-revalidate` | `same-origin` | Correct: browsers always revalidate SW |
| `/version.json` | `200` | `HIT` (age `166s`) | `public, max-age=0, must-revalidate` | `same-origin` | Returns `1.0.0-beta.2`; client uses `cache: 'no-store'` |
| `/_app/immutable/entry/start.CzA0Savw.js` | `200` | `HIT` (age `163s`) | `public, max-age=31536000, immutable` | `same-origin` | Correct long-lived immutable caching |
| `/_app/immutable/chunks/does-not-exist-404.js` | `404` | *(none)* | `public, max-age=31536000, immutable` | `same-origin` | Correctly 404s (not rewritten to `/200`); edge does not cache 404 |
| `/workbox-8ff3b771.js` | `200` | `HIT` (age `159s`) | `public, max-age=0, must-revalidate` | `same-origin` | Content-hashed, missing `immutable` header (F4) |
| `/theme-init.js` | `200` | `HIT` (age `169s`) | `public, max-age=0, must-revalidate` | `same-origin` | Render-blocking `<script>` in `app.html`; forces 304 revalidation (F4) |
| `/og-card.png` | `200` | `HIT` (age `2s`) | `public, max-age=0, must-revalidate` | `same-origin` | `same-origin` CORP blocks cross-origin browser previews (F3, F4) |
| `/models/vosk-model-small-fr-0.22.zip` | `200` / `206` | `HIT` (age `72s`) | `public, max-age=0, must-revalidate` | `same-origin` | `42,233,323` B, `Accept-Ranges: bytes`, versioned + SHA-256 pinned, missing `immutable` (F4) |
| `/models/does-not-exist-404.zip` | `404` | *(none)* | `public, max-age=0, must-revalidate` | `same-origin` | Correctly 404s |
| `/200.html?__WB_REVISION__=...` | `308` | *(none)* | `public, max-age=0, must-revalidate` | *(none)* | Redirects to `/200?__WB_REVISION__=...` (`200 HIT`) due to `cleanUrls: true` (F7) |
| `/does-not-exist-probe-404` | `200` | `HIT` (age `156s`) | `public, max-age=0, must-revalidate` | `same-origin` | Expected SPA fallback to `/200` -> SvelteKit `+error.svelte` |

---

## Detailed Findings

### F1 [Critical] — `compareVersions()` breaks on prerelease versions (`1.0.0-beta.2`)

**Location:** [updates.ts](../frenchpath/src/lib/platform/updates.ts), [package.json](../frenchpath/package.json), [UpdatesAndResetSection.svelte](../frenchpath/src/lib/settings/UpdatesAndResetSection.svelte)

`compareVersions(a, b)` splits on `.` and casts via `Number`. With `1.0.0-beta.2`, `partsB` becomes `[1, 0, NaN, 2]`, so `na !== nb` is `true` and `na > nb` is `false`, returning `-1` for `1.0.0-beta.3`, `1.0.0-rc.1`, `1.0.0`, `1.0.1`, and even `1.0.0-beta.2` itself. Fix: SemVer 2.0.0 comparison in `updates.ts` + regression tests in `updates.spec.ts`.

### F2 [High] — Backup restore & fresh-device sync leave `localStorage` mirrors stale

**Location:** [backup.ts](../frenchpath/src/lib/pwa/backup.ts), [mergeFile.ts](../frenchpath/src/lib/sync/mergeFile.ts), [DataPortabilitySection.svelte](../frenchpath/src/lib/settings/DataPortabilitySection.svelte), [theme-init.js](../frenchpath/static/theme-init.js), [+page.svelte](../frenchpath/src/routes/+page.svelte)

`importBackup()` and fresh-device `importSyncMerge()` replace IndexedDB `settings` atomically without syncing `PARAGLIDE_LOCALE`, `frenchpath:theme`, and `fp-onb-done`, silently ignoring restored `uiLanguage` on reload and causing theme flash / stale onboarding hint. Fix: add `syncSettingsMirrors(settings)` invoked immediately after atomic commit.

### F3 [Medium] — `Cross-Origin-Resource-Policy: same-origin` on `/og-card.png`

**Location:** [vercel.json](../frenchpath/vercel.json), [_headers](../frenchpath/static/_headers), [+layout.svelte](../frenchpath/src/routes/+layout.svelte)

Live `HEAD /og-card.png` returns `cross-origin-resource-policy: same-origin`, blocking cross-origin browser-rendered link previews. Fix: override `/og-card.png` to `Cross-Origin-Resource-Policy: cross-origin` in both `vercel.json` and `static/_headers`.

### F4 [Medium] — Missing browser `Cache-Control` on versioned model, hashed Workbox runtime, `/theme-init.js`, and icons

**Location:** [vercel.json](../frenchpath/vercel.json), [_headers](../frenchpath/static/_headers), [app.html](../frenchpath/src/app.html), [modelManifest.ts](../frenchpath/src/lib/speech/modelManifest.ts)

Only `/_app/immutable/*` carries explicit `Cache-Control`. Set `public, max-age=31536000, immutable` on `/models/*` and `/workbox-*.js`, `public, max-age=3600, stale-while-revalidate=86400` on `/theme-init.js`, and `public, max-age=86400, stale-while-revalidate=604800` on `/og-card.png`, `/icon.svg`, and PWA icons, keeping `/`, `/sw.js`, `/version.json`, and `/manifest.webmanifest` on `public, max-age=0, must-revalidate`.

### F5 [Medium] — Split read-modify-write races in `checkpoint.ts`, `learn/[unitId]`, and Home milestones

**Location:** [checkpoint.ts](../frenchpath/src/lib/assessment/checkpoint.ts), [learn/[unitId]/+page.svelte](../frenchpath/src/routes/learn/%5BunitId%5D/+page.svelte), [+page.svelte](../frenchpath/src/routes/+page.svelte)

Wrap the failed checkpoint check-and-put inside `writeAtomically(['assessments'], ...)` (matching `completeExam.ts`), and add atomic `settingsRepo.updateSettings(updater)` for `confidenceSnapshots` and `celebratedMilestones`.

### F6 [Optional] — Unpruned `frenchpath-chunks` runtime cache

**Location:** [vite.config.ts](../frenchpath/vite.config.ts)

Tighten `frenchpath-chunks` (which caches the unprecached `5.6 MB` `vosk-browser` chunk) from `maxEntries: 100` / `365d` to `maxEntries: 10` / `30d`.

### F7 [Optional] — `/200.html` precache `308` redirect hop

**Location:** [vercel.json](../frenchpath/vercel.json), [vite.config.ts](../frenchpath/vite.config.ts)

Verified non-breaking via Workbox's `copyRedirectedCacheableResponsesPlugin`; keep `200.html` for `vite preview`/Netlify/Capacitor parity.

---

## Verified Strengths (Checked & Cleared)

- Atomic multi-store domain writes (`completeLesson`, `recordReview`, `completeMockExam`, `awardAssessmentXp`, `replaceAllData`, `mergeAllDataAtomically`, `saveSettings`, `addStats`, `recordDailyActivity`).
- Point-in-time single-transaction read snapshots (`loadHomeSnapshot`, `loadProgressSnapshot` with 30-day `ts`-indexed `reviewLog`).
- Cross-tab FSRS optimizer lock (`navigator.locks`) + monotonic `generation` counter in `optimizer.ts`.
- Asset `404` isolation on `/_app/*` and `/models/*` (not rewritten to `/200`).
- Precache hygiene excluding `version.json`, `models/**`, `og-card.png`, `sitemap.xml`, and unused font subsets.
