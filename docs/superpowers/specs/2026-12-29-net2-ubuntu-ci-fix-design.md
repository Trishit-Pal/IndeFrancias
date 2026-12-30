# Ubuntu CI NET-2 Offline B2 Lesson Timeout — Investigation & Fix Design

**Date:** 2026-12-29
**Branch:** `fix/net2-ubuntu-sw-offline` (worktree `.worktrees/fix-net2-ubuntu-sw-offline`, branched from `main` at `18e7f2d`)
**Workflow under test:** `.github/workflows/e2e-full.yml` (`ubuntu-24.04`, Playwright Chromium `161.0.8219.4` / `v1260`)

## 1. Problem Statement

`NET-2` (`frenchpath/e2e/matrix/network-and-sw-faults.matrix.e2e.ts:51`) fails reproducibly on Ubuntu 24.04 GitHub Actions:

- Scheduled run on `main` (`18e7f2d`, run `52096853344`, 2026-12-27): failed at line 94 (`start-lesson` not visible within 15 s).
- PR #62 (`b02128f`, run `52467075821`, attempts 1 and 2, 2026-12-29): failed at the identical line 94.
- Local Windows runs (`chromium-1255`, `PORT=4174`, `VITE_E2E=1`): passed 3/3 times (`3.4s`–`3.6s`).

Captured Playwright error context from run `52467075821` confirms that after `context.setOffline(true)` and `swPage.goto('/learn/b2-unit-04')`, the SPA shell boots offline (`Offline — your progress is saved on this device.`), passes the `placedLevel: 'C1'` unlock check, and enters `phase = 'error'` (`Could not load the lesson`) inside `loadLesson()` (`frenchpath/src/routes/learn/[unitId]/+page.svelte`). Because `loadLesson()` swallows the caught error, CI logs do not identify which of the 40 dynamically imported unit modules (`loadUnit` + `buildLessonLexicon` in `frenchpath/src/lib/content/loader.ts`) or IndexedDB calls threw.

### Primary Suspects

1. **Dual-writer Cache API race:** `frenchpath/src/lib/pwa/warmLessons.ts` issues 28 parallel `cache.add(url)` calls into `frenchpath-lessons` from the page while `sw.js` (`frenchpath/vite.config.ts`) intercepts those same requests with Workbox `CacheFirst` + `ExpirationPlugin` writing to the same cache.
2. **Precache / SW route gap:** A precached anchor unit, shared chunk, or Workbox route mismatch causes one of the 40 offline module imports in `buildLessonLexicon('b2-unit-04')` to miss cache.
3. **Test synchronization / Playwright context quirk:** `NET-2` cuts network access as soon as `caches.open('frenchpath-lessons').keys().length >= 28` without checking exact membership of `/deferred-lessons.json` URLs or isolating Part A's `page.route('**/deferred-lessons.json', 500)` tab from Part B's `swPage` in the same `BrowserContext`.
4. **Non-network runtime exception in `loadLesson()`:** An IndexedDB or parser error thrown on Ubuntu Chromium `161` during offline navigation.

## 2. Architecture & Investigation Flow

### Phase A: Evidence-First Diagnostic Probe on Ubuntu CI

Add a minimal, temporary diagnostic probe in `frenchpath/e2e/matrix/network-and-sw-faults.matrix.e2e.ts` (`NET-2`) and `frenchpath/src/routes/learn/[unitId]/+page.svelte` (`loadLesson` `catch` block), keeping `playwright.config.ts`, `.github/workflows/e2e-full.yml`, and the other 223 E2E tests unchanged:

1. In `loadLesson()`'s `catch (err)` block (`frenchpath/src/routes/learn/[unitId]/+page.svelte`), temporarily record the serialized error message/stack on `(window as { __fpLastLessonLoadError?: string }).__fpLastLessonLoadError` (avoiding `console.error` so `strictGuard` in `NET-1` is unaffected, and avoiding `logDevWarn` which is compiled out under `vite build`). Revert this temporary hook before opening the PR.
2. Start `context.tracing` for `NET-2` and write `net2-trace.zip` directly to `testInfo.outputPath('net2-trace.zip')` on failure (since CI uses Playwright's `dot` reporter, in-memory `testInfo.attach` buffers are not written to `test-results/`).
3. Attach `requestfailed`, non-2xx `response`, and `console` listeners to `swPage` during Part B.
4. On failure, write `net2-diagnostics.json` directly to `testInfo.outputPath('net2-diagnostics.json')` (uploaded by `e2e-full.yml`'s `test-results` failure artifact step) and print a compact JSON summary via `console.error` in the Playwright Node runner so `gh run view --log-failed` surfaces it directly. Capture:
   - Exact URLs from `/deferred-lessons.json` compared against `caches.open('frenchpath-lessons').keys()` (listing any missing URLs).
   - Every Cache Storage cache name and entry count (`workbox-precache-*`, `frenchpath-lessons`, `frenchpath-chunks`).
   - `navigator.serviceWorker.controller` script URL and state before and after `swPage.goto('/learn/b2-unit-04')`.
   - `window.__fpLastLessonLoadError` from `swPage`, plus captured `requestfailed` records (`url`, `resourceType`, `errorText`), non-2xx responses, and `swPage` console errors.
5. Push the temporary diagnostic commit to `origin/fix/net2-ubuntu-sw-offline`, trigger `gh workflow run e2e-full.yml --ref fix/net2-ubuntu-sw-offline`, and inspect the `gh run view --log-failed` output plus downloaded `e2e-full-playwright-artifacts` (`net2-diagnostics.json` and `net2-trace.zip`).

### Phase B: Root-Cause Fix Decision Matrix

Select the minimal fix directly from the captured Ubuntu CI evidence:

| Proven Cause from `net2-diagnostics.json` | Targeted Fix | Regression Coverage |
|-------------------------------------------|--------------|---------------------|
| **A. Deferred cache race** (`frenchpath-lessons` missing/incomplete chunk or `cache.add` vs `sw.js` `CacheFirst` write contention) | Make `sw.js` the single writer in `frenchpath/src/lib/pwa/warmLessons.ts` using bounded-concurrency `fetch(url)` (removing competing window `cache.add(url)` writes while preserving existing `onLine` / `saveData` / `controller` / `installing` / `waiting` guards), and pair with exact `cache.match(url)` polling across `/deferred-lessons.json` in `NET-2` (since Workbox `CacheFirst` completes `cache.put` inside `event.waitUntil`). | Update `frenchpath/src/lib/pwa/warmLessons.spec.ts` to cover bounded single-writer `fetch` behavior and error tolerance. |
| **B. Precache or SW route gap** (a non-deferred pack, route chunk, or SW precache/runtime route misses offline) | Fix the specific `generateSW` / `stripDeferredFromPrecache` / `runtimeCaching` rule in `frenchpath/vite.config.ts`. | Add a static build assertion in `frenchpath/scripts/verify-dist.mjs` or `frenchpath/src/lib/pwa/deferredLessons.spec.ts`. |
| **C. Test synchronization / context leak** (all 40 unit chunks are validly cached, failure stems from Part A's routed tab remaining active or `keys.length >= 28` racing cache readability) | Isolate Part B cleanly in `NET-2` (unroute/close Part A or run Part B in a clean context) and poll exact `cache.match` presence for every URL in `/deferred-lessons.json` before `context.setOffline(true)` without weakening any offline assertion. | Verified by `NET-2` remaining strict (`offline-banner` + `start-lesson` visible offline under real SW). |
| **D. Runtime exception in `loadLesson()`** | Fix the exact runtime defect while preserving the `Could not load the lesson` fallback UI. | Add a unit or matrix test reproducing the caught condition. |

## 3. Non-Negotiables & Scope Guardrails

- No changes to CSP headers, network policy, `DB_VERSION`, `CURRENT_BACKUP_VERSION`, or `docs/spec/SPEC.md` §3 invariants / §7 ADRs.
- Do not modify `.github/workflows/e2e-full.yml` or relax `NET-2` timeouts/assertions to mask an offline failure.
- Drop temporary probe-only commits before opening the PR so `fix/net2-ubuntu-sw-offline` presents a clean, linear commit history rebased on `main`. Retain failure-only diagnostic attachments in `NET-2` only if they add zero runtime overhead on passing runs.
- Keep `feat/v1-1-wave-0-foundation` and all sibling worktrees untouched.

## 4. Verification & Definition of Done

1. **Local worktree verification** (`.worktrees/fix-net2-ubuntu-sw-offline/frenchpath`):
   - `npm run check`
   - `npm run lint`
   - `npm run spec:validate`
   - `npm run test:unit -- --run`
   - `npm run vercel-build` (`verify:dist`)
   - Local Playwright `e2e/matrix/network-and-sw-faults.matrix.e2e.ts` (`PORT=4174`, `VITE_E2E=1`)
2. **Ubuntu CI stability proof:**
   - Run `gh workflow run e2e-full.yml --ref fix/net2-ubuntu-sw-offline` and observe **2 consecutive green runs** on `ubuntu-24.04` / Chrome `161.0.8219.4`.
3. **Spec sync and PR handoff:**
   - Update `docs/spec/SPEC.md` §11 (and §4/§5 only if production files or test counts change) and re-run `npm run spec:validate`.
   - Open a PR against `main` using the 3-part `git-sync` body (`Summary`, `Evidence`, `Merge danger`; zero AI attribution) and watch `gh pr checks <n> --watch` until green (note: if the final fix touches only paths outside `e2e-full.yml`'s `pull_request` path filter, the 2 consecutive `workflow_dispatch` runs serve as the authoritative `e2e-full` proof alongside `ci.yml` `verify`).
