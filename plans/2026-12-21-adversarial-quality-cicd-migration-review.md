# FrenchPath — Post-Implementation Adversarial, Code-Quality, CI/CD & Migration Review

**Date:** 2026-12-21  
**Diff Reviewed:** `main...hardening/security-and-data-engine` (`a4316de...b5c4acd`, 8 commits, 147 files)  
**Lenses Applied:** `adversarial-review`, `code-quality`, `debugging-and-error-recovery`, `deployments-cicd`, `deprecation-and-migration`  
**Execution Note:** Three parallel read-only `research` subagent seats failed to start due to `RESOURCE_EXHAUSTED (429)` on the active model quota; per model-switching guardrails, no silent model fallback was performed and the multi-lens empirical audit + dry-run verification was executed directly against the repository, git history, Cargo metadata, and the installed `@capacitor/cli@8.6.2` Android template.

---

## 1. Verified Empirical Facts (`facts.md` Ledger)

| # | Claim Checked | Verdict | Method & Evidence |
|---|---|---|---|
| **V1** | `warmDeferredLessons()` races initial 4G SW precache install and thrashes `frenchpath-chunks` during `beta.3 -> beta.4` waiting-SW upgrades | **VERIFIED** | Read `frenchpath/src/routes/+layout.svelte:174-190`, `src/lib/pwa/warmLessons.ts:16-35`, and `vite.config.ts:175-198`. `warmDeferredLessons()` fires immediately alongside `registerSW()` without awaiting `navigator.serviceWorker.ready` or checking `registration.waiting`. While an old SW controls the tab and a new SW is waiting, `/deferred-lessons.json` (`cache: 'no-cache'`) returns the new build's 28 chunk hashes, which miss the old SW's `self.__FP_DEFERRED_LESSONS__` and fall through into `frenchpath-chunks` (`maxEntries: 10`), evicting the 5.52 MiB `vosk-browser` chunk. |
| **V2** | Capacitor `8.6.2` Android template matches `configure-android.mjs` regexes, and targets `compileSdkVersion = 36` | **VERIFIED** | Extracted `frenchpath/node_modules/@capacitor/cli/assets/android-template.tar.gz` and inspected `app/build.gradle`, `app/src/main/AndroidManifest.xml`, and `variables.gradle`. All 4 regexes in `scripts/configure-android.mjs` match; `frenchpath/assets/{icon.png,splash.png}` exist; `variables.gradle` sets `compileSdkVersion = 36` / `targetSdkVersion = 36`. |
| **V3** | `frenchpath/src-tauri/Cargo.toml` is valid (`name = "frenchpath"`), and `Cargo.lock` is currently uncommitted | **VERIFIED** | Ran `cargo metadata --no-deps --manifest-path frenchpath/src-tauri/Cargo.toml` (`frenchpath 0.1.0`, MIT) and listed `frenchpath/src-tauri/` (no `Cargo.lock`; `src-tauri/.gitignore` does not ignore `Cargo.lock`). |
| **V4** | `vercel.json` SPA rewrite `/((?!_app/|audio/|models/).*)` rewrites missing `/workbox-*.js`, `/sw.js`, `/version.json`, and `/deferred-lessons.json` to `/200` (`200 OK` HTML) | **VERIFIED** | Read `frenchpath/vercel.json:6,83` and `src/lib/security/headers.spec.ts:193-206`. A missing `/workbox-<old>.js` during deploy skew matches both the `/200` HTML rewrite and `Cache-Control: public, max-age=31536000, immutable`. |
| **V5** | Legacy scripts in `frenchpath/scripts/` overwrite curated 12-language packs with invalid `U+09B5` / 2-space / 9-lang shapes if invoked | **VERIFIED** | Read `scripts/seed-regional-glosses.ts:30-51` (`buildRegionalGlosses` -> `devanagariToBengali`), `scripts/seed-b1-c1.ts:11-46` (overwrites B1–C1 back to 6-card templates), and `scripts/translate-glosses.ts:23-49` (9-language partial map, 2-space JSON). |
| **V6** | Live `v1.0.0-beta.2` (`a4316de`) rejects `formatVersion: 2` `.fpsync` files as `sync_not_a_sync_file`, and current `crypto.ts` also rejects future `formatVersion: 3+` as `sync_not_a_sync_file` | **VERIFIED** | Compared `git show a4316de:frenchpath/src/lib/sync/crypto.ts` (`formatVersion: z.literal(1)`) against `src/lib/sync/crypto.ts:69-72,164-166` and `src/lib/pwa/dataFileMessage.ts:7,20`. |
| **V7** | `checkForUpdate()` returns `null` ("up to date") instead of throwing `UpdateCheckError` when `version.json` contains a non-SemVer string | **VERIFIED** | Read `src/lib/platform/updates.ts:20-22,38-47,70-80,115-120`: `updateInfoSchema` accepts any `z.string()`, `Number("garbage")` yields `NaN`, `NaN > 1` is `false`, returning `-1` (`<= 0` -> `null`). |
| **V8** | `validate-spec.ts` Invariant 5 check iterates over `signoff.uiLocales` rather than `LANGUAGES` and ignores `mockExams` | **VERIFIED** | Read `frenchpath/scripts/validate-spec.ts:52-79`. Removing a locale key from `docs/proofread-signoff.json` skips the check and allows dropping `beta: true` in `languages.ts`. |
| **V9** | ASR `releaseModelUrl(url)` in `asr.ts` does not prematurely revoke the 42 MB `blob:` URL | **VERIFIED (Safe)** | Read `frenchpath/src/lib/speech/asr.ts:22-29`: `releaseModelUrl(url)` sits in `finally` after `await createModel(url)` settles (Vosk's worker fetches and unpacks the archive before `createModel` resolves). |

---

## 2. Axis A — Standards, Security, CI/CD, Error-Recovery & Migration Findings

### Critical

1. **SW `warmDeferredLessons()` 4G install race & waiting-SW `frenchpath-chunks` cache thrashing** — `frenchpath/src/routes/+layout.svelte:189`, `frenchpath/src/lib/pwa/warmLessons.ts:16-35`
   - **Mechanism & Timeline:** (a) On cold first visit, `warmDeferredLessons()` runs immediately alongside `registerSW()`, downloading ~1.48 MiB of deferred B1–C1 chunks concurrently with Workbox's 3.86 MiB precache install. (b) On deploy upgrade (`beta.3 -> beta.4`) while the new SW sits in `waiting` behind `UpdateToast`, `fetch('/deferred-lessons.json', { cache: 'no-cache' })` pulls `beta.4` chunk URLs and `cache.add()` routes 28 non-matching `/_app/immutable/chunks/*.js` requests through `beta.3`'s active SW into `frenchpath-chunks` (`maxEntries: 10`), evicting `vosk-browser`.
   - **Fix (`L1`):** Await `navigator.serviceWorker.ready`, abort warming when `!navigator.serviceWorker.controller || reg.installing || reg.waiting`, schedule warming on an idle tick after SW readiness, and add unit coverage in `src/lib/pwa/warmLessons.spec.ts`.

2. **Release pipeline Android SDK 36 license gate, non-idempotent `gh release create`, and missing `src-tauri/Cargo.lock`** — `.github/workflows/release.yml:80-108,141`, `frenchpath/src-tauri/`
   - **Mechanism & Timeline:** (a) Capacitor 8.6.2 targets `compileSdkVersion = 36`; without accepting Android SDK licenses / ensuring `platforms;android-36` via `sdkmanager`, `./gradlew assembleRelease` can fail on runner image skew. (b) Retrying a failed `publish` job runs `gh release create "$TAG"`, failing with `422 already_exists`. (c) `src-tauri/Cargo.lock` is uncommitted, leaving Tauri binary dependencies floating at tag time and weakening `.github/dependabot.yml` (`cargo`) + `security-audit.yml`.
   - **Fix (`L2`):** Accept SDK licenses + ensure `platforms;android-36` in `release.yml`, make `publish` idempotent (`gh release view` -> `upload --clobber` else `create`), and generate/commit `frenchpath/src-tauri/Cargo.lock` (updating `security-audit.yml` & `docs/testing.md` note).

### Required

3. **Vercel SPA rewrite `/200` swallows missing root control/SW files (`workbox-*.js`, `sw.js`, `version.json`, `deferred-lessons.json`, `manifest.webmanifest`)** — `frenchpath/vercel.json:6`, `frenchpath/src/lib/security/headers.spec.ts:193-206`
   - **Mechanism & Consequence:** Any 404 on `/workbox-<hash>.js` is rewritten to `/200` (`200 OK` HTML) and stamped with `Cache-Control: public, max-age=31536000, immutable`, poisoning the browser cache for a year.
   - **Fix (`L3`):** Exclude `workbox-`, `sw\\.js$`, `version\\.json$`, `deferred-lessons\\.json$`, and `manifest\\.webmanifest$` from the `/200` rewrite negative lookahead and assert all five in `headers.spec.ts`.

4. **Malformed `version.json` SemVer string silently returns "up to date" (`null`)** — `frenchpath/src/lib/platform/updates.ts:20-22,70-80`
   - **Mechanism & Consequence:** `Number("non-numeric")` produces `NaN` in `parseVersion()`, causing `compareVersions(remote, current)` to return `-1` instead of throwing `UpdateCheckError`.
   - **Fix (`L5`):** Validate `version` against a strict SemVer 2.0.0 regex in `updateInfoSchema` and add a failing-first regression test in `updates.spec.ts`.

5. **Vacuous locale loop in `validate-spec.ts` & missing runtime `exerciseSchema` check on mock exams in `validate-content.ts`** — `frenchpath/scripts/validate-spec.ts:71-78`, `frenchpath/scripts/validate-content.ts:75-95`
   - **Mechanism & Consequence:** `validate-spec.ts` loops over `signoff.uiLocales` instead of `LANGUAGES` (so deleting a key from `docs/proofread-signoff.json` bypasses Invariant 5) and ignores `signoff.mockExams`. `validateExam()` skips runtime `exerciseSchema.safeParse(item)` and `reorder` / `cloze.accept` checks on exam items.
   - **Fix (`L6`):** Iterate over authoritative `LANGUAGES` (`info.beta === false` except `en`/`hi`/`hinglish`) and required `mockExams` IDs in `validate-spec.ts`; run `exerciseSchema.safeParse(item)` + shared exercise semantic checks inside `validateExam()`.

6. **`.fpsync` `formatVersion` forward/backward migration skew** — `frenchpath/src/lib/sync/crypto.ts:69-72,162-167`
   - **Mechanism & Consequence:** Future `formatVersion > 2` envelopes throw `sync_not_a_sync_file` instead of `backup_version_unsupported`. Additionally, un-reloaded `v1.0.0-beta.2` clients reject `v2` envelopes as `sync_not_a_sync_file`.
   - **Fix (`L4` + `D1`):** Lock `L4` (detect integer `formatVersion > 2` before `safeParse` and throw `DataFileError('backup_version_unsupported', ...)` + test in `crypto.spec.ts`). Ask `D1` on immediate `v2` writes vs 2-phase expand/contract.

7. **Unguarded legacy destructive content/gloss scripts** — `frenchpath/package.json:25`, `frenchpath/scripts/{seed-b1-c1.ts,seed-regional-glosses.ts,translate-glosses.ts,migrate-glosses.ts,seed-bridge-quizzes.ts,seed-hints-*.ts}`
   - **Mechanism & Consequence:** Running any of these legacy scripts overwrites the 58 curated packs with invalid `U+09B5` shifted Bengali, 9-locale partial maps, or 6-card Priya/Arjun templates.
   - **Fix (`D2`):** Gate on user choice between CLI safety guard (`--force-legacy-overwrite`) + removing `content:translate-glosses` from `package.json` vs deleting retired one-off seeders.

### Optional / Consider

8. ** Component unit/source regression test for `ReadingExercise.svelte` multi-question draft state** — `frenchpath/src/lib/lesson/exercises/ReadingExercise.svelte:22-48`
   - Covered end-to-end by `e2e/app.e2e.ts:123` and `e2e/analytics-and-exam.e2e.ts:54` against the 2-question `delf-a2-r3` item; extracting the pure `applyReadingChoice(current, qIndex, optionIndex, questionCount)` helper into a unit-tested function would also give fast Node red/green coverage (`L7`, trivial 15-line pure helper + spec).

---

## 3. Axis B — Spec Pass (`SPEC.md` & `plans/*.md`)

1. **Partly-met / wrong-rule items (addressed by `L1`, `L2`, `L6` above):**
   - `plans/2026-12-15-v1-0-0-ga-completeness-plan.md:91` (`B3` lazy post-idle warming): deferred precache works (`3,864.5 KiB`), but client trigger lacked `serviceWorker.ready` / `!reg.waiting` gating (`L1`).
   - `plans/2026-12-15-v1-0-0-ga-completeness-plan.md:118-119` (`docs/proofread-signoff.json` gate): `validate-spec.ts` did not iterate over authoritative `LANGUAGES` or verify `mockExams` keys (`L6`).
   - `plans/2026-12-15-security-and-data-engine-hardening-plan.md:83` (`Cargo.lock` audit): `src-tauri/Cargo.lock` not yet committed (`L2`).
2. **Plan-vs-schema wording note (no code defect):**
   - `plans/2026-12-15-v1-0-0-ga-completeness-plan.md:103` (`reorder` `words` forming `answer`): `reorderExerciseSchema` (`schema.ts:147-153`) has no `answer` field (`words` is the canonical ordered sequence); `validate-content.ts:153-158` enforces `>= 2` non-blank tiles.
3. **Human / Deployment-gated items still open (expected):**
   - Merging/pushing to `main` and re-probing live `https://frenchpath.vercel.app` headers (`D3`), native-speaker review of `frenchpath/review-packets/` + `docs/proofread-signoff.json` sign-offs, physical-device QA in `docs/launch-checklist.md`, and tagging `v1.0.0`.

---

## 4. Technical Locks (`L1`–`L7`, Ready to Execute) & Decision Gate (`D1`–`D3`)

### Locked Technical Fixes (one clear right answer)
- **L1:** Gate `warmDeferredLessons()` behind `navigator.serviceWorker.ready`, skip when `!controller || reg.installing || reg.waiting`, run on post-ready idle callback, and add `warmLessons.spec.ts`.
- **L2:** Commit `frenchpath/src-tauri/Cargo.lock`, add Android SDK 36 license/platform step and idempotent `gh release view / upload --clobber / create` in `.github/workflows/release.yml`, and update `security-audit.yml` / `docs/testing.md`.
- **L3:** Exclude `workbox-`, `sw.js`, `version.json`, `deferred-lessons.json`, and `manifest.webmanifest` from `vercel.json` `/200` SPA rewrite and assert in `headers.spec.ts`.
- **L4:** Throw `DataFileError('backup_version_unsupported', ...)` when `decryptPayload()` encounters an integer `formatVersion > 2` (+ negative test in `crypto.spec.ts`).
- **L5:** Require valid SemVer 2.0.0 strings in `updates.ts` `updateInfoSchema` so malformed `version.json` throws `UpdateCheckError` (+ negative test in `updates.spec.ts`).
- **L6:** Harden `validate-spec.ts` to check authoritative `LANGUAGES` + `mockExams` sign-off keys, and harden `validate-content.ts` `validateExam()` with runtime `exerciseSchema` + `cloze`/`reorder` checks.
- **L7:** Extract pure `applyReadingChoice()` helper for `ReadingExercise.svelte` with direct Node unit regression tests.

### Open Human Decisions (Gate — CLOSED 2026-12-21)

| ID | Question | Chosen Decision |
|---|---|---|
| **D1** | `.fpsync` `formatVersion: 2` rollout policy | **Write `formatVersion: 2` immediately in `v1.0.0-beta.3`** (keep `v1` readable; throw `backup_version_unsupported` on integer `formatVersion > 2`). |
| **D2** | Legacy destructive content/gloss scripts | **Guard in place with `--force-legacy-overwrite`** across legacy destructive seed/gloss scripts and remove `content:translate-glosses` from `package.json`. |
| **D3** | Git / Vercel deployment action | **Apply all verified fixes + red/green tests locally on `hardening/security-and-data-engine` first** (do not push yet). |

---

## 5. Red-to-Green Execution & Verification Summary

- **Red Phase (`debugging-and-error-recovery`):** Added failing regression tests first across `warmLessons.spec.ts` (3 tests), `headers.spec.ts` (5 rewrite exclusions), `crypto.spec.ts` (`formatVersion: 3`), and `updates.spec.ts` (malformed SemVer strings). Confirmed all 4 suites failed red (`7 failed`) for the exact predicted defects before editing implementation code.
- **Green Phase:** Implemented `L1`–`L7` + `D1`–`D2`, generated `frenchpath/src-tauri/Cargo.lock` (`386` locked crates), and added `readingChoice.spec.ts` + `legacyScriptGuard.spec.ts`. Confirmed all 6 targeted suites turned green (`65/65` tests).
- **Full Gate Sweep (all exit `0`):**
  - Legacy guard negative probe: `npx tsx scripts/seed-b1-c1.ts` exited `1` (`Refusing to run retired destructive script...`).
  - `npm run spec:validate`: OK (`11 sections, 183 file anchors, 9 links`).
  - `npm run security:pins`: OK (`3 workflow files SHA-pinned`).
  - `npm run content:validate` & `npm run content:proofread`: OK (`58 units, 4 mock exams, 12 placement anchors, 0 flags`).
  - `npm run check` & `npm run lint`: `0 errors, 0 warnings`, Prettier clean.
  - `npm run test:unit -- --run`: `91 passed (91)`, `927 passed (927)`.
  - `npm run vercel-build` (`verify:dist`): OK (`187 entries, 3865.9 KiB / 4394.5 KiB budget`).
  - Playwright E2E (`deep-link.e2e.ts`, `update-prompt.e2e.ts`, `analytics-and-exam.e2e.ts`): `7 passed`.
