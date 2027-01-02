# Adversarial, Auth & Code-Quality Review — FrenchPath GA PR #69

> **DEGRADED: single-reviewer pass** — Both dispatched read-only `research` subagent seats (`43c65be7`, `2b9bf940`) failed to start due to `RESOURCE_EXHAUSTED` (HTTP 429). All findings below were audited directly against `2a42e74...ccc69c9` (PR #69) and `75d17ac...2a42e74` (Wave 1) and empirically verified in [facts.md](./facts.md).

---

## Axis 1 — Code Quality Standards, Security & Auth Findings

### Critical

1. **`C1` — Offline audio pack downloader writes to `fp-audio-packs` while Workbox `sw.js` only serves `frenchpath-audio` (`matchCachedStudioClip` is dead code)**
   - **Files:** `frenchpath/src/lib/audio/audioSource.ts:16-17, 49-61, 130`, `frenchpath/vite.config.ts:207-215`, `frenchpath/src/lib/audio/tts.ts:220`, `frenchpath/build/sw.js:3`
   - **Failure timeline:** Learner opens `/settings`, downloads the `A1` pack (`OfflineAudioPacksCard` shows `"Ready offline"`), enables Airplane Mode, and opens `/learn/a1-unit-01` or `/learn/a1-unit-03` Dictation. `tts.ts` runs `new Audio('/audio/f_<hash>.mp3').play()`. Workbox's `CacheFirst` route in `sw.js` checks **only** `'frenchpath-audio'` (miss), tries network `fetch()` (offline error), and drops to OS `speechSynthesis` (or silence when no OS French voice exists). Meanwhile `matchCachedStudioClip()` (`audioSource.ts:49-61`) has zero callers, and `frenchpath-audio` `maxEntries: 1600` cannot hold all `3,092` two-voice clips without eviction.
   - **Fix (`L1`):** Store and query offline packs directly in `'frenchpath-audio'` (raising `maxEntries` to `3200` in `vite.config.ts`, while checking legacy `'fp-audio-packs'` on fallback), wire `matchCachedStudioClip()` -> revocable `blob:` URL fallback in `tts.ts` when `new Audio(url)` fails prior to SW claim, and add an offline Airplane-Mode playback assertion to `e2e/tts.e2e.ts`.

### Required (Hard Rules & Error/Concurrency Contracts)

2. **`R1` — Silent error path on Onboarding Step 1 shortcuts (`no error path may render nothing`)**
   - **File:** `frenchpath/src/lib/components/OnboardingWizard.svelte:105, 138-149, 205-209`
   - **Mechanism:** `finish()` sets `saveError = true` when `onComplete()` throws (e.g. `QuotaExceededError` or blocked private-mode IndexedDB), but `{#if saveError}` is rendered only inside `{:else if step === 'ready'}`. Tapping `"Start from A1 now"` or `"Take placement check"` on Step 1 renders nothing on failure.
   - **Fix (`L2`):** Hoist `{#if saveError}` outside the step conditional so all steps display `m.save_failed_banner()`.

3. **`R2` — Sticky false negative in `probeStudioAudioAvailable()` (`Hard Rule 3` sibling drift vs `speech/asr.ts` & `lexiconIndex.ts`)**
   - **File:** `frenchpath/src/lib/audio/audioSource.ts:28, 70-89`
   - **Mechanism:** `availabilityProbe` memoizes `Promise<false>` on a single transient `HEAD` failure (e.g. captive portal / momentary 4G drop while `navigator.onLine === true`) and shares one promise across `'f'` and `'m'`. Every subsequent Listening/Dictation exercise displays missing-voice warnings until a full page reload.
   - **Fix (`L3`):** Key the probe by `StudioVoiceCode` and reset the cached entry to `null` whenever it resolves to `false`.

4. **`R3` — Missing `syncExporting` re-entrancy guard in `SyncMergeCard.svelte` & duplicate mount refresh / voice race in `OfflineAudioPacksCard.svelte` (`Hard Rule 3`)**
   - **Files:** `frenchpath/src/lib/settings/SyncMergeCard.svelte:35-54, 134-141`, `frenchpath/src/lib/settings/OfflineAudioPacksCard.svelte:47-59, 72-78`
   - **Mechanism:** `SyncMergeCard.syncExport()` runs 600k-iteration PBKDF2 (`exportSyncFile`) + `shareOrDownloadWebFile` without the `exporting` guard / `disabled` / `aria-busy` pattern used in sibling `BackupRestoreCard.svelte`. `OfflineAudioPacksCard.svelte` calls `refresh(activeVoice)` in both `onMount` and `$effect` (double-scanning Cache Storage on mount), reads mutable `activeVoice` after `await downloadAudioPack`, and lacks a `refreshSeq` / unmount guard.
   - **Fix (`L4`):** Add `syncExporting` guard + `disabled`/`aria-busy` to `SyncMergeCard.svelte`; drop redundant `onMount` in `OfflineAudioPacksCard.svelte`, capture `const voice = activeVoice` per action, and guard async status writes with `refreshSeq` + `mounted`.

5. **`R4` — Barrel `$lib/db` import & optimistic `clearedCount` before `resolveMistake()` commits in `MistakeInboxStage.svelte`**
   - **File:** `frenchpath/src/lib/practice/MistakeInboxStage.svelte:5, 57-68`
   - **Mechanism:** Imports `mistakesRepo` from the 10-store barrel `$lib/db` instead of `$lib/db/repositories/mistakes`, lacks an in-flight `checking` guard while awaiting IndexedDB, and increments `clearedCount += 1` even if `resolveMistake()` rejects.
   - **Fix (`L5`):** Import `resolveMistake` directly from `$lib/db/repositories/mistakes`, guard `checking`, and increment `clearedCount` only when `resolveMistake()` succeeds.

### Auth, Cryptographic Vault & Deployment Protection Audit (`/auth`)

6. **`A1` — In-app progression gate authorization on Mistake Inbox (`Policy Choice Q1`)**
   - **File:** `frenchpath/src/lib/practice/practiceSnapshot.ts:50-73, 128-154`
   - **Mechanism:** `loadPracticeSnapshot()` does not cross-check `activeMistakes` against `computeUnitStates()`. If a learner places at `B2`, misses a `B2` exercise, and resets placement to `A1` in Settings (`placedLevel = null`), `/learn/b2-*` locks via `gateLockReason` while `/practice` Mistake Inbox still serves that `B2` exercise. Sent to Question Gate `Q1`.

7. **`A2` — Public feedback URL credential stripping (`L6`), Static-SPA middleware/proxy guard (`L7`), and Vercel Auth posture**
   - `diagnostics.ts:12-21`: Reject `url.username || url.password` in `resolvePublicFeedbackUrl` (`L6`).
   - `auditPolicy.mjs:128` & `verify-audit.mjs:23`: Also scan root/src for `middleware.[jt]s` and `proxy.[jt]s` (`auth` skill entrypoints) so any server/edge auth middleware immediately invalidates `STATIC_SPA_ALLOWLIST` (`L7`).
   - **Constitutional check (`SPEC.md` §3 Invariant 1 vs `/auth`):** Production (`https://frenchpath.vercel.app`) must remain zero-account and zero-backend (Clerk/Better Auth/Descope/Auth0 are prohibited in-app). Preview PR deployments already use platform-level Vercel Authentication without app code; if external reviewer SSO is ever needed on previews, Vercel Passport provides edge OIDC protection without violating Invariant 1.

### Hard Rule 1 File-Size & Responsibility Audit (`Optional / FYI`)

- **Cohesive single-responsibility files (`200–310L`):** `BackupRestoreCard.svelte` (`264L`), `SyncMergeCard.svelte` (`255L`), `MistakeInboxStage.svelte` (`252L`), `OnboardingWizard.svelte` (`248L`), `HomeCompanionRail.svelte` (`209L`), `AudioAppearanceSection.svelte` (`209L`), `tts.ts` (`307L`). Each owns one self-contained surface/modal/facade; splitting further would add prop-drilling without reducing concepts.
- **Route coordinators (`>350L`):** `routes/practice/+page.svelte` (`397L`), `routes/+page.svelte` (`431L`), and `routes/learn/[unitId]/+page.svelte` (`588L`, down from `800L`). `learn/[unitId]/+page.svelte` still mixes lesson state-machine transitions with active-exercise form markup (`Optional` post-GA extraction into `createLessonSession.svelte.ts` to avoid churning 40 E2E suites right before GA).

---

## Axis 2 — Spec Pass (Plan & `SPEC.md` Compliance)

### 1. Missing or Partly Met Requirements
- **Desktop/Android installer size budget (`docs/launch-checklist.md:80` vs `package.json:38,41`):** Adding `npm run audio:fetch` (`+49.2 MiB` unpacked in `static/audio/`) to `build:cap` and `build:desktop` causes Capacitor/Tauri (`frontendDist: "../build"`) to bundle all `3,092` MP3s inside `.apk`/`.exe`, raising installer sizes from `~55–90 MB` to `~105–140 MB` while `docs/launch-checklist.md:80` still specifies `~55–90 MB`. Sent to Question Gate `Q2`.
- **`audioManifestData.json` duration field (`production_grade_plan.md:197`):** Plan noted `(clip hash, duration, CEFR band)`; implementation stores `[band, femaleBytes, maleBytes]` (`HTMLAudioElement.onended` drives playback end natively, saving ~15 KiB in the manifest chunk).

### 2. Scope Creep / Unrequested Changes
- None. Every modified file maps directly to Waves 1–6 or their verification tests.

### 3. Looks Done, Wrong Rule
- **Offline audio pack playback (`production_grade_plan.md:205-207`, `SPEC.md` §4 `CAP-TTS`):** Spec states offline-downloaded packs play studio MP3s when offline before falling back to OS `speechSynthesis`. Due to the `'fp-audio-packs'` vs `'frenchpath-audio'` cache split (`Critical C1`), offline pack downloads fail in Airplane Mode.
- **Cohort 1 Reddit sourcing (`production_grade_plan.md:264`):** Reddit returned `HTTP 403` to unauthenticated JSON clients; adhering to anti-scraping rules, `docs/growth/first-customers-cohort-1.md` sourced 8 qualified rows + 2 Adjacent rows from verified Hacker News and Lemmy public APIs and scheduled manual logged-in browser checks for `r/learnfrench` and `r/Indians_StudyAbroad` on Day 1.

---

## Whole-Program Release Audit (Rollback, Cutover & Distribution)

- **Rollback safety:** `DB_VERSION=3` and `CURRENT_BACKUP_VERSION=4` are unchanged from `main` (`75d17ac`), so reverting PR #69 on `main` causes zero `DatabaseNewerError` or backup incompatibility.
- **Live-session cutover:** `routes/practice/+page.svelte:56-65` holds `shellChrome.holdUpdateForActiveDrill = true` during both `drill-active` and `mistakes-active`, preventing `UpdateToast` reload prompts mid-retry.
- **Distribution:** `audio-pack-v1` is immutable and SHA-256-verified (`502d7586...`) before extraction (`fetch-audio-pack.mjs:38-40`).

---

## Locked Technical Items (`L1`–`L7`, one right answer)

| ID | Locked Fix |
| --- | --- |
| `L1` | Unify offline pack storage on `'frenchpath-audio'` (`maxEntries: 3200` in `vite.config.ts`, plus legacy `'fp-audio-packs'` check), wire `matchCachedStudioClip()` `blob:` fallback in `tts.ts` when SW is not yet controlling, and add an Airplane-Mode playback E2E test in `e2e/tts.e2e.ts`. |
| `L2` | Render `{#if saveError}` across all steps in `OnboardingWizard.svelte` so Step 1 quick-start / placement errors are visible. |
| `L3` | Key `probeStudioAudioAvailable` by `StudioVoiceCode` and clear cached promise on `false` so transient offline/4G failures retry. |
| `L4` | Add `syncExporting` re-entrancy guard (`disabled` + `aria-busy`) to `SyncMergeCard.svelte`; remove duplicate `onMount` in `OfflineAudioPacksCard.svelte`, pin `voice` per action, and add `refreshSeq` + unmount guard. |
| `L5` | Import `resolveMistake` directly from `$lib/db/repositories/mistakes` in `MistakeInboxStage.svelte`, guard in-flight `checking`, and increment `clearedCount` only after `resolveMistake()` resolves. |
| `L6` | Reject URLs with `username` or `password` in `resolvePublicFeedbackUrl` (`diagnostics.ts`). |
| `L7` | Extend `verify-audit.mjs` + `auditPolicy.mjs` `SERVER_FILE_RE` to detect root/src `middleware.[jt]s` and `proxy.[jt]s`. |

## Gate Decisions (`D1`–`D3`, Gate Closed 2027-01-02)

| ID | Question | Human Decision |
| --- | --- | --- |
| `D1` | Mistake Inbox authorization after placement reset | Filter Mistake Inbox to currently unlocked units (keeps mistakes in IndexedDB so they reappear once unlocked, matching `/learn` gates). |
| `D2` | Studio audio pack in desktop `.exe` and Android `.apk` builds | Keep both studio voices bundled offline in `.apk`/`.exe` and update `docs/launch-checklist.md` expected installer size to `~105–140 MB`. |
| `D3` | Fix scope and PR #69 merge posture | Apply Locked fixes `L1`–`L7` + `D1`/`D2` on `feat/ga-wave-2-data-safety` (PR #69), re-verify all 7 CI checks green, and hold merge for final human sign-off. |

## Remediation Status (2027-01-02)

PR #69 (`ccc69c9`) squash-merged onto `main` at `222b8b2` while remediation was in flight. All Locked items (`L1`–`L7`) and Gate decisions (`D1`–`D2`) are packaged cleanly on `fix/ga-pr69-review-remediation` directly atop `origin/main` (`222b8b2`), with the follow-up PR held open for final human sign-off per `D3`.
