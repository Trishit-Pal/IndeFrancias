# Review Brief — FrenchPath Web PWA GA (PR #69 & Wave 1)

**Date:** 2027-01-02  
**Branch Under Review:** `feat/ga-wave-2-data-safety` (PR #69)  
**Pinned Three-Dot Diff Base -> Head:** `2a42e7477535cc42efb6bea7f17dd6f20de1557a...ccc69c9e70873172775c0fcf0b66f35f78b09c03` (`82` files changed, `+5050 / -1469`)  
**Wave 1 Commit Already Merged on `main`:** `75d17ac...2a42e74` (PR #67 — supply-chain SCA audit policy `frenchpath/scripts/lib/auditPolicy.mjs`, `frenchpath/scripts/verify-audit.mjs`, `frenchpath/src/lib/security/auditPolicy.spec.ts`, `.github/workflows/ci.yml`, `.github/workflows/security-audit.yml`, `docs/ml-roadmap.md`)  
**Authoritative Spec & Design:** `docs/spec/SPEC.md`, `PRODUCT.md`, `DESIGN.md` (ADR-11 Riviera & Terracotta), `docs/launch-checklist.md`

## Verified Empirical Baseline (2027-01-02)

- `npm run security:pins`: 4 workflow files SHA-pinned
- `npm run security:audit`: `0 blocking high/critical advisories across full dependency tree (server files: 0)` (`GHSA-3R8G-JCQQ-3P5J` allowlisted only when `serverFiles.length === 0`)
- `npm run spec:validate`: `11 sections, 212 file anchors, 9 links verified`
- `npm run content:validate` & `npm run content:proofread` (`--launch` + full): 58 units, 4 mock exams, 12 placement anchors, `0` flags
- `npm run check`: `svelte-check found 0 errors and 0 warnings`
- `npm run lint`: Prettier + ESLint clean
- `npm run test:unit -- --run`: `100` files, `987` tests passed
- `npm run vercel-build` (`verify:dist`): `3,092` studio MP3 clips unpacked from SHA-256-verified GitHub Release `audio-pack-v1`, `197` SW precache entries, `3,871.0 KiB / 4,394.5 KiB` budget, `0` `/audio/*` or `.mp3` leaks in `sw.js`
- `impeccable detect --json` on all 24 touched `.svelte` files: `[]`
- GitHub Actions on PR #69 (`ccc69c9`): 7/7 green (`verify` x2, `secrets` x2, `e2e-full` 231 tests on Ubuntu 24.04, `Vercel` preview deploy, `Vercel Preview Comments`)

## Approved GA Plan Specification (Waves 1–6 Summary for Spec Axis)

1. **Wave 1 (Supply-Chain & `main` Protection — merged in `2a42e74`):**
   - Eliminate critical/high npm advisories; add blocking full-tree SCA audit (`npm run security:audit`) in `.github/workflows/ci.yml` and `.github/workflows/security-audit.yml` with a mechanically guarded static-SPA policy if a server-only SvelteKit advisory remains.
   - Activate GitHub `main` branch protection ruleset; document post-GA `vosk-browser -> onnxruntime-web` (`'unsafe-eval' -> 'wasm-unsafe-eval'`) CSP milestone in `docs/ml-roadmap.md`.
2. **Wave 2 (iOS Data Safety, Web Share Level 2 & Route Decomposition):**
   - Tighten `shouldNudgeBackup` threshold from 14 days to **3 days** when `iosBrowserTab === true` (`isIosWebKitBrowserTab()`), paired with inline Add-to-Home-Screen guidance on Home (`HomeBanners.svelte`).
   - Add Web Share API Level 2 file sharing (`shareOrDownloadWebFile`) with graceful anchor-download fallback (ignoring `AbortError` on OS share-sheet cancel; safety copies always use direct download).
   - Split `DataPortabilitySection.svelte` (`<180`–`250` lines each) into `BackupRestoreCard.svelte` and `SyncMergeCard.svelte`, **wiring `shareOrDownloadWebFile` into both exports**.
   - Decompose `routes/+page.svelte` and `routes/learn/[unitId]/+page.svelte` along clean presentation/state seams.
3. **Wave 3 (Studio-Quality Offline French Audio — `CAP-TTS`):**
   - Synthesize content-addressed `48 kbps` mono `.mp3` clips (`f_<sha256_16>.mp3` via `Kokoro-82M ff_siwis` Apache-2.0; `m_<sha256_16>.mp3` via permissive `Piper` French male MIT/CC-BY-4.0) across all 58 units + 4 mock exams and emit deferred `audioManifestData.json`.
   - Fetch and SHA-256-verify the release audio pack into gitignored `static/audio/` during `vercel-build`, `build:cap`, and `build:desktop` using traversal-proof archive extraction (`safeTarExtract.mjs`); assert in `verify-dist.mjs` that `>= 3000` clips exist and `0` `/audio/*` files leak into `sw.js` immediate precache; set `Cache-Control: public, max-age=31536000, immutable` on `/audio/*` in `vercel.json` and `static/_headers`.
   - Play studio `/audio/<key>.mp3` first respecting `audioSpeed` (`playbackRate`) and `onEnd` (never firing `onEnd` on explicit `stopSpeaking()`), falling back transparently to OS Web Speech / native TTS when offline and uncached.
   - Return `true` from `hasFrenchVoice()` whenever a studio clip is cached or online; expose per-CEFR (`A1`, `A2`, `B1`, `B2`, `C1`, `EXAMS`) offline audio pack download/delete controls in Settings (`OfflineAudioPacksCard.svelte`); clear `fp-audio-packs` and `frenchpath-audio` on Reset (`wipeLocalData.ts`); update open-source/voice credits in `AboutSection.svelte`.
4. **Wave 4 (Live Mistake Inbox on `/practice`):**
   - Record objective exercise misses (non-exam, in Lesson & Checkpoint) via `mistakesRepo.recordMistake({ source, unitId, exerciseId, exerciseType, cefrLevel, lastWrongAnswer, rubricRuleIds })` without blocking grading UI.
   - Read unresolved `mistakes` inside `loadPracticeSnapshot()`'s single readonly transaction (`['settings', 'srsCards', 'mistakes']`).
   - Split `routes/practice/+page.svelte` into focused components (`QuickDrillStage.svelte`, `MistakeInboxStage.svelte`) and run a `max-w-2xl` retry-to-clear runner reusing `<Exercise>` + `shellChrome.holdUpdateForActiveDrill`, resolving items (`mistakesRepo.resolveMistake(id)`) on clean retry without mutating FSRS/XP, localized across all 13 UI locales.
5. **Wave 5 (`Persuade` Welcome Preview, No-GitHub Feedback & Non-PII Diagnostics):**
   - Split `OnboardingWizard.svelte` into `OnboardingWelcomeStep.svelte` and `OnboardingPlanStep.svelte` (`<180` lines per file); Step 1 offers 1-tap `Start from A1 now` and 1-tap `Take 2-min placement` shortcuts alongside inline language picker and offline/zero-account proof.
   - Build strictly non-PII 8-field allowlisted `buildDiagnosticSummary(version)` (`{ version, dbVersion, locale, online, swControlled, storagePersisted, iosBrowserTab, viewport }`).
   - Add primary `https:`-validated `VITE_PUBLIC_FEEDBACK_FORM_URL` link (`rel="noopener noreferrer"`), secondary GitHub Issues link, and 1-tap `Copy diagnostic info` in `AboutSection.svelte`; update `routes/privacy/+page.svelte` `LAST_UPDATED` and all 13 `messages/*.json`.
6. **Wave 6 (Review Packets, Positioning & `first-customers` Branch A Rollout):**
   - Remove deprecated `## Register` from `PRODUCT.md` and add 5-line positioning + disqualifier brief.
   - Run `npm run content:export-review` keeping `(beta)` badges intact per SPEC §3 Invariant 5 (`docs/proofread-signoff.json` unchanged).
   - Close out permanent `https://frenchpath.vercel.app` domain decision in `docs/launch-checklist.md`; sync `docs/spec/SPEC.md` (§4, §5, §11) and `memory.md`.
   - Record `<= 10` scored public-post demand-signal prospects from original pages with `< 90`-word manual reply drafts and 7-day plan in `docs/growth/first-customers-cohort-1.md`.

## Constitutional Constraints (`docs/spec/SPEC.md` §3)

1. On-device only, permanently — no backend, no user account, ever; sync is device-to-device or zero-knowledge E2EE.
2. Zero runtime AI.
3. Free, privacy-first.
4. Strict `default-src 'self'` CSP (with documented M2.6 / 2026-11-10 `blob:` / `'unsafe-eval'` Vosk exceptions and zero external runtime origins).
5. Native-speaker proofread hard gate (`(beta)` remains until signed off in `docs/proofread-signoff.json`).
6. Accessibility + non-coercive gamification (WCAG 2.1 AA, keyboard operable, `aria-live`, `prefers-reduced-motion`, `>= 44px` touch targets).
7. Green-and-synced Definition of Done.
