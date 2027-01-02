# FrenchPath — v1.0.0 GA End-to-End Completeness Plan

**Date:** 2026-12-15  
**Baseline:** `main` at `a4316de` (`v1.0.0-beta.2`, live at `https://frenchpath.vercel.app`)  
**Authoritative spec:** [SPEC.md](../docs/spec/SPEC.md)  
**Related docs:** [launch-checklist.md](../docs/launch-checklist.md), [content-curation.md](../docs/content-curation.md), [i18n-pending.md](../docs/i18n-pending.md), [architecture-map.md](../docs/architecture-map.md), [android-init.md](../docs/android-init.md), [testing.md](../docs/testing.md)

---

## 1. Locked Architecture & Scope Decisions

All design branches were resolved prior to execution:

1. **Release Target:** Full `v1.0.0` GA track (`M2` + `M3` + `M4`), executed across 4 independent, testable waves.
2. **Production Origin:** `https://frenchpath.vercel.app` is the permanent production origin (IndexedDB is origin-scoped; no domain migration).
3. **i18n Bundle Strategy:** Fix all confirmed CDN, Service Worker, and architecture review findings (`F1`–`F6`) while retaining synchronous Paraglide messages (`m.*()`) so offline language switching works with zero refactor risk.
4. **Content & Exam Curation:** Phased, strictly append-only batches:
   - Wave 2 deepens A1 units `03–12`, A2 units `01–12` (22 units) to ~12–15 cards/exercises each, and expands `delf-a2` to 4–5 realistic items per auto-graded *épreuve*.
   - Wave 3 replaces all 34 B1–C1 template packs with original pedagogical French and authentic 12-language native-script glosses, expands `delf-b1`, `delf-b2`, and `dalf-c1` mock exams, and drives `npm run content:proofread` to `0` flags across all 58 units + 4 exams.
5. **Proofread & Sign-off (Invariant 5):** Build a unified proofread-packet exporter and tracked sign-off manifest (`docs/proofread-signoff.json`) covering French content packs (A1–C1), the 4 DELF/DALF mock exams, and the 10 beta Indic UI locales (`messages/*.json`). Levels remain in `BETA_LEVELS` until human native-speaker sign-off is recorded.
6. **Desktop & Android Packaging (`M2.1`):** Fix Tauri desktop version/metadata drift (`tauri.conf.json` + `Cargo.toml`), add a deterministic `configure-android.mjs` helper (patching `RECORD_AUDIO`, env-driven signing, Riviera `#f7f3ec` assets, and `versionName`/`versionCode`), and add a SHA-pinned, tag-triggered `.github/workflows/release.yml` building Windows `.exe` and Android `.apk` with `verify:dist` and SHA-256 checksums without blocking web GA.
7. **Constitutional Invariants:** Zero runtime backend or accounts, zero runtime AI, strict `default-src 'self'` CSP, no `DB_VERSION` (`2`) or `CURRENT_BACKUP_VERSION` (`3`) schema bumps, no silent auto-reloads on SW update or restore.

---

## 2. Empirical Baseline Findings (From `v1.0.0-beta.2` Live & Code Audit)

| ID | Severity | Area | Verified Issue |
|---|---|---|---|
| **F1** | Critical | Updates (`updates.ts`) | `compareVersions()` splits on `.` and casts via `Number`, turning `1.0.0-beta.2` into `[1, 0, NaN, 2]`. Because `NaN !== NaN` is `true` and `x > NaN` is `false`, it returns `-1` for `1.0.0-beta.3`, `1.0.0-rc.1`, `1.0.0`, and `1.0.1` — opt-in update checks permanently say "up to date". |
| **F2** | High | Restore & Sync (`backup.ts`, `mergeFile.ts`) | `importBackup()` and fresh-device `importSyncMerge()` atomically replace IndexedDB `settings` without updating `localStorage` boot mirrors (`PARAGLIDE_LOCALE`, `frenchpath:theme`, `fp-onb-done`). Restored `uiLanguage` is silently ignored on reload, theme flashes before hydration, and stale `fp-onb-done` persists. |
| **F3** | Medium | CDN / Security (`vercel.json`, `_headers`) | Live `HEAD /og-card.png` returns `Cross-Origin-Resource-Policy: same-origin` (inherited from `/(.*)`), blocking cross-origin browser-rendered link previews. |
| **F4** | Medium | CDN Caching (`vercel.json`, `_headers`) | Live probes confirm `public, max-age=0, must-revalidate` on `/models/vosk-model-small-fr-0.22.zip` (`42.2 MB`, versioned + SHA-256 pinned), `/workbox-*.js` (content-hashed), render-blocking `/theme-init.js` (`776 B`), `/og-card.png`, and PWA icons. |
| **F5** | Medium | Concurrency (`checkpoint.ts`, `learn`, `home`) | Failed checkpoint attempts in `checkpoint.ts` split `getAssessment` and `saveAssessment` across two transactions (unlike `completeExam.ts`), allowing a concurrent failure to clobber a pass. `confidenceSnapshots` and `celebratedMilestones` also perform cross-transaction array read-modify-write. |
| **F6** | Optional | Service Worker (`vite.config.ts`) | `frenchpath-chunks` (`CacheFirst`, `maxEntries: 100`, `365d`) caches the unprecached `5.6 MB` `vosk-browser` dynamic chunk, and `cleanupOutdatedCaches` does not prune custom runtime caches — old builds can accumulate across deploys. |
| **F7** | FYI | CDN / SW (`vercel.json`, `vite.config.ts`) | `cleanUrls: true` causes `/200.html?__WB_REVISION__=...` to incur an uncached `308 -> /200` hop on SW install/update. Verified non-breaking via Workbox's `copyRedirectedCacheableResponsesPlugin`; keep `200.html` for `vite preview`/Netlify/Capacitor parity. |

**Additional Pre-Execution Blind Spots Folded In:**
- **B1 (Mock Exams):** `dalf-c1.ts` has only 1 listening item (22-word exact transcription with `accept: []`) and 1 reading MCQ worth all `25/25` points (instant elimination on one miss); `delf-a2.ts` has 2 items per section and a raw emoji in `instructions`. None of the 4 exams are checked by `content:validate` / `content:proofread`.
- **B2 (Desktop/Android Packaging):** `src-tauri/tauri.conf.json` is hardcoded to `"version": "0.0.1"` and `src-tauri/Cargo.toml` has placeholder metadata (`"A Tauri App"` / `authors = ["you"]`). Bare `cap add android` omits `RECORD_AUDIO` permission (breaking mic capture in APK), Riviera `#f7f3ec` assets, and env-driven release signing.
- **B3 (4G Precache Bloat):** `vite.config.ts` eagerly precaches all 58 `lesson-*.js` chunks (`3,533 KiB` today), and `verify-dist.mjs` has no size ceiling. Deepening 56 units will add ~1.5–2.2 MB to first-visit 4G precache unless B1–C1 non-placement chunks move to post-idle runtime warming with a hard precache byte budget.
- **B4 (Content Validators):** `validate-content.ts` and `proofread-report.ts` lack checks for cloze `{{}}` tokens, solvable `reorder.words` tiles, unique MCQ/reading distractors, complete 12-locale glosses without template phrases, and `/placement` anchor stability (`unit-02/06/10` across A1–B2).
- **B5 (`headers.spec.ts` Parser):** `parseNetlifyHeaders()` flattens all non-`/*` lines of `static/_headers` into one `Map`, which would mask regressions on `/*` once per-path overrides are added; Vercel uses `path-to-regexp` while Netlify uses `*` splats.
- **B6 (Cross-Tab Coherence):** Adding a `storage` listener in `+layout.svelte` keeps theme and `shellChrome.dueCount` live across open tabs once `F2` syncs `localStorage` mirrors.

**Content Inventory Baseline (`a4316de`):**
- **A1 (12 units):** `01: 15/17`, `02: 14/15` (deepened); `03–10: 4–6 cards / 6 exercises`; `11–12: 8/8`. `content:proofread:launch`: `0` flags.
- **A2 (12 units):** `01–08: 5–6 cards / 6 exercises`; `09–12: 8/8`. `content:proofread:launch`: `0` flags.
- **B1 (12 units), B2 (12 units), C1 (10 units):** `6/6` (B1–B2) and `6/8` (C1) template-seeded packs with **1,224** `content:proofread` flags (generic Priya/Arjun bridge copy and English strings inside `ta`/`te`/`kn` gloss fields).
- **Mock Exams (4 files):** `delf-a2.ts`, `delf-b1.ts`, `delf-b2.ts`, `dalf-c1.ts` (1–2 items per listening/reading section).

---

## 3. Wave 1 — Hardening (`F1`–`F6`), Validators, Unified Proofread Tooling & Release CI (`v1.0.0-beta.3`)

**Branch:** `feat/v1-0-0-beta-3-hardening-and-tooling`

### 3.1 SemVer 2.0.0 Comparison (`F1`)
- Update [updates.ts](../frenchpath/src/lib/platform/updates.ts):
  - Parse optional leading `v`, strip build metadata (`+...`), split on first `-` into numeric `major.minor.patch` core and optional dot-separated prerelease identifiers.
  - Order rules per SemVer 2.0.0: compare core numerically; absence of prerelease > presence of prerelease; compare prerelease identifiers left-to-right (numeric vs numeric numerically, numeric < alphanumeric, alphanumeric lexically; longer array wins if prefix equal).
- Expand [updates.spec.ts](../frenchpath/src/lib/platform/updates.spec.ts) covering:
  - `1.0.0-beta.2 < 1.0.0-beta.3 < 1.0.0-beta.10 < 1.0.0-rc.1 < 1.0.0 < 1.0.1`
  - `compareVersions('1.0.0-beta.2', '1.0.0-beta.2') === 0`
  - `checkForUpdate('1.0.0-beta.2')` returning `UpdateInfo` for `1.0.0-beta.3` and `1.0.0`.

### 3.2 Restore & Sync `localStorage` Mirror Synchronization + Cross-Tab Coherence (`F2`, `B6`)
- Create `frenchpath/src/lib/pwa/settingsMirrors.ts` + `settingsMirrors.spec.ts`:
  - Export `ONBOARDED_HINT_KEY = 'fp-onb-done'`.
  - Export `syncSettingsMirrors(settings: Settings | null)`: best-effort `try/catch` sync for:
    - `THEME_STORAGE_KEY` (`frenchpath:theme`): set to `settings.theme` or remove when `null`.
    - `ONBOARDED_HINT_KEY` (`fp-onb-done`): set `'1'` when `settings?.onboarded === true`, otherwise remove.
    - Paraglide `localStorageKey` (`PARAGLIDE_LOCALE`): set to `settings.uiLanguage` when valid, or remove when `null`.
  - Export `setOnboardedHint(done: boolean)` helper and adopt it in [placement.ts](../frenchpath/src/lib/assessment/placement.ts), [LearningPrefsSection.svelte](../frenchpath/src/lib/settings/LearningPrefsSection.svelte), and [+page.svelte](../frenchpath/src/routes/+page.svelte).
- Wire `syncSettingsMirrors` immediately after atomic DB commit in:
  - [backup.ts](../frenchpath/src/lib/pwa/backup.ts) (`importBackupInner` after `replaceAllData(p)`).
  - [mergeFile.ts](../frenchpath/src/lib/sync/mergeFile.ts) (`importSyncMergeInner` after `mergeAllDataAtomically(...)`, using the committed `merged.settings`).
- Add a lightweight `window.addEventListener('storage', ...)` listener in [+layout.svelte](../frenchpath/src/routes/+layout.svelte) so theme changes or restore/sync mirror updates in Tab A immediately update Tab B's theme and refresh `shellChrome.dueCount`.
- Add unit tests in `backup.spec.ts` and `mergeFile.spec.ts` confirming all three `localStorage` mirrors reflect restored/merged settings (and that failed/rejected imports never mutate mirrors).

### 3.3 CDN Caching, CORP Override, Precache Budget & SW Runtime Bounds (`F3`, `F4`, `F6`, `B3`, `B5`)
- Update [vercel.json](../frenchpath/vercel.json) (`path-to-regexp` syntax) and [static/_headers](../frenchpath/static/_headers) (Netlify `*` splat syntax) in lockstep:
  - Keep global security headers on `/(.*)` / `/*` (`CORP: same-origin`, `COOP: same-origin`, `HSTS`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `CSP: frame-ancestors 'none'`).
  - `/og-card.png`: `Cross-Origin-Resource-Policy: cross-origin` and `Cache-Control: public, max-age=86400, stale-while-revalidate=604800`.
  - `/models/(.*)` (`/models/*`) and `/workbox-(.*)\\.js` (`/workbox-*.js`): `Cache-Control: public, max-age=31536000, immutable`.
  - `/theme-init.js` (unhashed): `Cache-Control: public, max-age=3600, stale-while-revalidate=86400`.
  - `/icon.svg`, `/pwa-(.*)\\.png` (`/pwa-*.png`), `/apple-touch-icon-(.*)\\.png` (`/apple-touch-icon-*.png`), `/maskable-icon-(.*)\\.png` (`/maskable-icon-*.png`): `Cache-Control: public, max-age=86400, stale-while-revalidate=604800`.
  - Keep `/`, `/sw.js`, `/version.json`, `/manifest.webmanifest`, `/sitemap.xml`, `/robots.txt` at default `public, max-age=0, must-revalidate`.
- Refactor [headers.spec.ts](../frenchpath/src/lib/security/headers.spec.ts) to parse per-route header maps for BOTH `vercel.json` and `static/_headers` (fixing the flat-map bug in `parseNetlifyHeaders()`) and assert exact route-by-route parity for security headers, `/og-card.png` CORP, and all `Cache-Control` rules.
- Update [vite.config.ts](../frenchpath/vite.config.ts) and [verify-dist.mjs](../frenchpath/scripts/verify-dist.mjs) for 4G precache control:
  - Keep the app shell, A1–A2 packs, and the 6 B1/B2 `/placement` anchor packs (`b1-unit-02/06/10`, `b2-unit-02/06/10`) in immediate SW precache; exclude remaining B1–C1 lesson chunks (`lesson-b1-*`, `lesson-b2-*`, `lesson-c1-*` other than placement anchors) from blocking initial install precache and cache them via a dedicated `frenchpath-lessons` `CacheFirst` runtime cache (`maxEntries: 64`, `maxAgeSeconds: 60 * 60 * 24 * 180`) warmed lazily after idle so first-visit install stays ~3 MB while offline access remains complete.
  - Tighten `frenchpath-chunks` runtime cache (which catches the 5.6 MB `vosk-browser` dynamic chunk) to `maxEntries: 10`, `maxAgeSeconds: 60 * 60 * 24 * 30` (30 days).
  - Add a precache total byte budget assertion (`MAX_PRECACHE_BYTES`) to [verify-dist.mjs](../frenchpath/scripts/verify-dist.mjs) so Wave 2/3 content growth cannot silently bloat initial 4G install.

### 3.4 Atomic Read-Modify-Write Transactions (`F5`)
- Update [checkpoint.ts](../frenchpath/src/lib/assessment/checkpoint.ts): execute the failed-attempt `existing?.xpAwarded > 0` check and `assessments.put(...)` inside a single `writeAtomically(['assessments'], ...)` transaction. Add unit coverage in `checkpoint.spec.ts` verifying a failed attempt never overwrites an existing pass.
- Update [settings.ts](../frenchpath/src/lib/db/repositories/settings.ts): add `updateSettings(updater: (current: Settings) => Partial<Settings>): Promise<Settings>` running read + pure transform + `put` inside one `writeAtomically(['settings'], ...)` transaction (+ unit test in `repositories.spec.ts` verifying concurrent updates merge without lost writes).
- Migrate `answerConfidence` in [learn/[unitId]/+page.svelte](../frenchpath/src/routes/learn/%5BunitId%5D/+page.svelte) and `checkStreakMilestones` in [+page.svelte](../frenchpath/src/routes/+page.svelte) to `settingsRepo.updateSettings(...)`.

### 3.5 Pre-Curation Content & Exam Validators (`B1`, `B4`)
- Strengthen [validate-content.ts](../frenchpath/scripts/validate-content.ts):
  - Assert every `cloze` exercise text contains `{{}}` and `accept` covers `answer`.
  - Assert every `reorder` exercise's `words` tiles can actually form `answer` (normalized comparison).
  - Assert every `mcq` and `reading` question has unique options and valid `answerIndex` bounds.
  - Validate the 4 DELF/DALF mock exams (`src/content/exams/*.ts`): non-empty sections, unique item IDs, no raw structural emoji in instructions, and valid option bounds.
  - Assert `/placement` anchor stability: verify every unit in `PLACEMENT_UNIT_IDS` (`a1/a2/b1/b2` units `02, 06, 10`) yields a valid objective exercise via `pickObjectiveExercise`.
- Strengthen [proofread-report.ts](../frenchpath/scripts/proofread-report.ts):
  - Flag template placeholder markers (`"key idea:"`, `"essential for Priya"`, `"Arjun prefers"`) and missing locales across the 12 gloss languages on cards/examples.
  - Include the 4 DELF/DALF mock exams in full proofread reporting.

### 3.6 Unified French + Exam + Indic Proofread Tooling, Packaging Prep & Release CI (`B2`)
- Add `frenchpath/scripts/export-review-packets.ts` and `"content:export-review": "tsx scripts/export-review-packets.ts"` in [package.json](../frenchpath/package.json):
  - Generates untracked reviewer sheets under `frenchpath/review-packets/` (add `review-packets/` to `.gitignore`):
    - One Markdown + CSV packet per CEFR level (`A1`–`C1`): unit objectives, bridge copy, cards (French, gender, IPA, example, glosses), and exercises (prompts, answers, coach notes).
    - One Markdown + CSV packet for the 4 DELF/DALF mock exams (`delf-a2`, `delf-b1`, `delf-b2`, `dalf-c1`).
    - One Markdown + CSV packet per beta Indic UI locale (`bn`, `ta`, `te`, `kn`, `mr`, `gu`, `pa`, `ml`, `or`, `as`) showing key, English reference, Hindi reference, and target locale string.
- Add `docs/proofread-signoff.json`:
  - Schema tracks `cefrLevels` (`A1`–`C1`), `mockExams` (`delf-a2`..`dalf-c1`), and `uiLocales` (10 beta Indic locales) with `{ status: "pending" | "signed_off", reviewer: string | null, signedAt: string | null, commit: string | null, notes: string }`.
  - Extend [validate-spec.ts](../frenchpath/scripts/validate-spec.ts) to enforce Invariant 5 automatically: any CEFR level removed from `BETA_LEVELS` (`schema.ts`) or beta Indic locale graduated in `languages.ts` must have `status === "signed_off"` in `docs/proofread-signoff.json`.
- Reconcile stale unit counts (`18`/`52` -> `24`/`58`) and beta-pill policy in [docs/content-curation.md](../docs/content-curation.md) and stale splash hex (`#E5DACF` -> `#f7f3ec`) in [docs/android-init.md](../docs/android-init.md).
- Fix desktop & Android packaging metadata (`B2`):
  - Update [tauri.conf.json](../frenchpath/src-tauri/tauri.conf.json) to `"version": "../package.json"` and clean [Cargo.toml](../frenchpath/src-tauri/Cargo.toml) (`name = "frenchpath"`, proper description, license, and repository; keep `lib` name consistent with `src/main.rs`).
  - Add `frenchpath/scripts/configure-android.mjs` (idempotent, run after `npx cap add android` both locally and in CI): patches `AndroidManifest.xml` with `android.permission.RECORD_AUDIO` and `android.permission.MODIFY_AUDIO_SETTINGS`, injects the env-driven `signingConfigs.release` block into `android/app/build.gradle`, syncs `versionName`/`versionCode` from `package.json`, and runs `npx capacitor-assets generate --android --splashBackgroundColor "#f7f3ec"`.
- Add GitHub Issue templates under `.github/ISSUE_TEMPLATE/`:
  - `bug_report.yml` (browser/OS/offline state, route, version)
  - `proofread_correction.yml` (French unit/card/exercise/exam ID or Indic locale key, current text, suggested native correction)
  - `feature_request.yml` (aligned with offline/no-backend constitution)
- Add `.github/workflows/release.yml`:
  - Triggers: tag push `v*` and `workflow_dispatch`.
  - Security: all third-party actions pinned by full commit SHA, top-level `permissions: { contents: read }`, explicit job timeouts, `contents: write` scoped strictly to the `publish` job.
  - `build-windows` (`windows-latest`): Node 22 + Rust stable -> `npm ci && npm run i18n:compile && npm run build:desktop` (runs `model:fetch`, `version:emit`, `tauri build`, `verify:dist`) -> uploads NSIS `.exe` + SHA-256.
  - `build-android` (`ubuntu-24.04`): Node 22 + JDK 21 + Android SDK -> `npm ci && npm run i18n:compile && npm run build:cap && npx cap add android && node scripts/configure-android.mjs && npx cap sync android` -> signs with `FRENCHPATH_KEYSTORE_B64` secrets when present (otherwise builds unsigned release APK) -> uploads `.apk` + SHA-256.
  - `publish` (`ubuntu-24.04`): downloads artifacts, generates `SHA256SUMS.txt`, creates GitHub Release (auto-marked prerelease when tag contains `-`).
- Bump [package.json](../frenchpath/package.json) to `1.0.0-beta.3`, sync [SPEC.md](../docs/spec/SPEC.md) (§4, §5, §11), update `memory.md`, merge to `main`, push, and re-probe live `https://frenchpath.vercel.app` headers.

---

## 4. Wave 2 — A1 & A2 Content Depth + DELF A2 Mock Exam Curation (22 Units + 1 Exam)

**Branches:**
- `feat/content-depth-a1` — A1 units `03–12` (10 units; `01–02` already deepened to 15/17 and 14/15)
- `feat/content-depth-a2` — A2 units `01–12` (12 units) + `src/content/exams/delf-a2.ts`

**Authoring Rules (Non-Negotiable):**
1. **Strict append-only IDs:** Keep every existing `card.id` and `exercise.id` untouched so learners' saved `srsCards` and `reviewLog` entries never orphan (`referentialIntegrity.spec.ts` enforces this). Preserve `/placement` anchor exercises on `a1-unit-06/10` and `a2-unit-02/06/10`.
2. **Target depth per unit:** 12–15 cards (accurate `gender`, `ipa`, `forms`, natural French `example`, all 12 native-script `glosses`) and 12–15 exercises spanning MCQ, cloze, conjugation, gender, reorder, matching, listening, dictation, reading, translation, and speak.
3. **DELF A2 Mock Exam (`delf-a2.ts`):** Expand listening and reading *épreuves* from 2 items to 4–5 authentic A2 items each with forgiving `accept` variants and clean instructions (zero raw emoji).
4. **Pedagogical quality:** Original French examples grounded in everyday and Indian-learner contexts; complete, non-truncated `coachNote` explanations; zero English bleed in French answer fields or Indic gloss fields.
5. **Checkpoints & budgets:** Verify `content:validate`, `content:proofread:launch`, `referentialIntegrity.spec.ts`, and `verify:dist` precache budget after every 4-unit sub-batch.
6. **BETA status preserved:** All newly authored French remains in `BETA_LEVELS` until Wave 4 human native-speaker sign-off.

---

## 5. Wave 3 — B1, B2 & C1 Full Curation + DELF B1/B2 & DALF C1 Mock Exams (34 Units + 3 Exams -> 0 Proofread Flags)

**Branches:**
- `feat/content-curate-b1` — B1 units `01–12` + `src/content/exams/delf-b1.ts`
- `feat/content-curate-b2` — B2 units `01–12` + `src/content/exams/delf-b2.ts`
- `feat/content-curate-c1` — C1 units `01–10` + `src/content/exams/dalf-c1.ts`

**Execution Plan:**
1. Replace all template-seeded content from `scripts/seed-b1-c1.ts` across all 34 packs:
   - Eliminate repeated Priya/Arjun placeholder bridges and generic `"key idea: ..."` card glosses.
   - Author authentic CEFR B1 (narratives, opinions, work/travel, DELF B1 prep), B2 (argumentation, debate, formal correspondence, DELF B2 prep), and C1 (nuanced discourse, synthesis, register shifts, DALF C1 prep) vocabulary, examples, reading passages, and exercises.
   - Author complete 12-language native-script glosses (fixing all 1,224 `ta`/`te`/`kn` and other script flags) while keeping existing card/exercise IDs append-only and preserving `/placement` anchors (`b1/b2` units `02, 06, 10`).
2. Upgrade `delf-b1.ts`, `delf-b2.ts`, and `dalf-c1.ts` mock exams:
   - Expand listening and reading sections to 4–5 realistic items each (replacing brittle single-item verbatim C1 transcription and single-MCQ 25-point reading elimination with multi-item comprehension and forgiving `accept` lists).
3. Verify `npm run content:proofread` (full 58 units + 4 exams) exits `0` with **0 flags**.
4. Promote `Content proofread (B1–C1 report)` in [.github/workflows/ci.yml](../.github/workflows/ci.yml) from `continue-on-error: true` to a blocking CI check.
5. Verify precache byte budget and build hygiene via `npm run vercel-build` (`verify:dist`).

---

## 6. Wave 4 — Native-Speaker Sign-off, Real-Device QA & `v1.0.0` GA Release

1. **Export Reviewer Packets:** Run `npm run content:export-review` and distribute per-level French packets (A1–A2 first, then B1–C1), mock exam packets, and 10 beta Indic UI locale packets to qualified native speakers.
2. **Apply Corrections & Record Sign-offs:** Land reviewer PRs/corrections, update `docs/proofread-signoff.json` (`status: "signed_off"`, reviewer, date, commit), and graduate signed-off levels out of `BETA_LEVELS` ([schema.ts](../frenchpath/src/lib/content/schema.ts)) and signed-off locales out of beta status ([languages.ts](../frenchpath/src/lib/i18n/languages.ts)).
3. **Complete Real-Device Manual QA ([launch-checklist.md](../docs/launch-checklist.md)):**
   - Chrome Android install / Add to Home Screen.
   - Airplane-mode lesson completion + SRS review after single online visit.
   - Backup export -> corrupt-file rejection -> valid restore round-trip on a physical phone.
   - Hindi, Hinglish, and Indic script rendering check on phone (Devanagari, Tamil, Telugu, Kannada, Bengali, Gujarati, Gurmukhi, Malayalam, Odia, Assamese).
   - Microphone Record-and-Compare and Vosk opt-in download on real device (web + signed APK).
4. **Tag & Ship `v1.0.0`:**
   - Bump [package.json](../frenchpath/package.json) to `1.0.0` (automatically picked up by `tauri.conf.json` and `configure-android.mjs`), sync [SPEC.md](../docs/spec/SPEC.md), [launch-checklist.md](../docs/launch-checklist.md), and `memory.md`.
   - Run full automated, E2E, Lighthouse, and live Vercel header checks.
   - Push annotated tag `v1.0.0` to trigger `.github/workflows/release.yml`, verify installer sizes (~55–90 MB with bundled Vosk model) and `SHA256SUMS.txt`, and announce GA.

---

## 7. Definition of Done & Verification Gates (Every Wave)

Run from `frenchpath/` unless noted:

```powershell
npm run spec:validate
npm run check
npm run lint
npm run test:unit -- --run
npm run content:validate
npm run content:proofread:launch
# From Wave 3 onward:
npm run content:proofread
npm run vercel-build
# Playwright E2E (PORT=4174 avoids host port 4173 conflict; set PLAYWRIGHT_CHROME_PATH on Windows if needed):
$env:PORT = '4174'; npm run test:e2e
```

From repo root after updating `memory.md`:

```powershell
node "$env:USERPROFILE\.agents\skills\session-memory\scripts\check-memory.mjs"
```

After deploying Wave 1 to Vercel, re-verify live response headers on `https://frenchpath.vercel.app`:
- `/og-card.png`: `cross-origin-resource-policy: cross-origin`, `cache-control: public, max-age=86400, stale-while-revalidate=604800`
- `/models/vosk-model-small-fr-0.22.zip` and `/workbox-*.js`: `cache-control: public, max-age=31536000, immutable`
- `/theme-init.js`: `cache-control: public, max-age=3600, stale-while-revalidate=86400`
- `/icon.svg`, `/pwa-*.png`, `/apple-touch-icon-*.png`, `/maskable-icon-*.png`: `cache-control: public, max-age=86400, stale-while-revalidate=604800`
- `/`, `/sw.js`, `/version.json`: `cache-control: public, max-age=0, must-revalidate`
