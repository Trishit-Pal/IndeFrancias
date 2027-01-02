# FrenchPath — v1.1 Learner Experience & Pedagogy Program Plan (Revisited)

**Date:** 2026-12-21  
**Baseline:** `v1.0.0-beta.3` (`test/e2e-exhaustive-boundary-matrix` at `d11a993` / `main` at `39bee5b`)  
**Authoritative spec:** [SPEC.md](../docs/spec/SPEC.md) · [DESIGN.md](../DESIGN.md) · [PRODUCT.md](../PRODUCT.md)  
**Target track:** Post-`v1.0.0` (`v1.1` multi-wave program — each wave ships as an independent, green vertical-slice PR without blocking `v1.0.0` GA proofreads or phone QA)

---

## Hardening & Impeccable Audits Folded In

1. **SW Precache Budget Guard (`verify-dist.mjs`):** Generalize `deferredLessons.mjs` so `content/verbs/`, `content/faux-amis/`, `content/dialogues/`, and `audioManifestData` chunks defer out of initial 4G precache (`< 4,394.5 KiB`) and warm post-idle.
2. **5-Tab Adaptive Shell (`AppNav.svelte`):** Engineer 5 primary tabs (`Path`, `Review`, `Practice`, `Progress`, `Settings`) across `320px` portrait, `<=500px` short-landscape `64px` left rail (`overflow-y: auto` guard), and desktop top bar, with Indic label height discipline and active state across `/practice/*` and `/lexicon`.
3. **Sync Security & Overwrite Detection (`mergeFile.ts`, `backup.ts`):** Add `mistakes` and `practiceProgress` timestamps/dateKeys to `assertNoFutureDates()` (`+24h` skew guard) and `hasDataToLose()`, and enforce canonical key order in `v3ToV4`.
4. **Session-Route Update Hold (`updatePrompt.ts`):** Hold `UpdateToast` on `/practice/dialogues/` and active inline verb/mistake drills (`shellChrome.holdUpdateForActiveDrill`).
5. **Content-Addressed Audio (`generate-audio.py`):** Hash `${voice}:${normalizedText}` to `/audio/${prefix}_${hash16}.mp3` for zero-duplication incremental synthesis and `ShadowingPlayer` real-time sync.
6. **Self-Hosted `/models/ort/` Hygiene:** Keep `onnxruntime-web` WASM binaries under `/models/ort/` so they inherit `globIgnores: ['**/models/**']`, immutable CDN caching, and Vercel `/200` rewrite exclusions.
7. **Riviera & Terracotta Operate/Read Craft (`DESIGN.md` ADR-11):** Verdigris acts, Terracotta rewards, Olive confirms, Coastal Blue informs; `-text` cuts for coloured copy; 7-state interactive matrix; zero emoji; zero unasked edits to stale `.impeccable/design.json`.

---

## Phases

### Phase 0 (Wave 0): Data Engine v3, Backup/Sync v4, Deferred Content Guard & `/practice` 5-Tab Shell

Verified when: `DB_VERSION = 3` upgrades cleanly from v1/v2 IndexedDB without data loss, `CURRENT_BACKUP_VERSION = 4` migrates v1–v3 backups and merges `mistakes` + `practiceProgress` idempotently while rejecting future-dated sync envelopes, generalized deferred chunks keep precache under budget, and the 5th `/practice` primary tab passes desktop/mobile/landscape layout, 13-locale walk, and WCAG 2.1 AA checks.  
Files to touch: `frenchpath/src/lib/db/{schema.ts,db.ts,index.ts,db.spec.ts,repositories/mistakes.ts,repositories/practiceProgress.ts,repositories.spec.ts}`, `frenchpath/src/lib/pwa/{backupSchema.ts,backupSchema.spec.ts,migrations.ts,migrations.spec.ts,backup.ts,backup.spec.ts,merge.ts,merge.spec.ts,updatePrompt.ts,updatePrompt.spec.ts,deferredLessons.spec.ts}`, `frenchpath/src/lib/sync/{mergeFile.ts,mergeFile.spec.ts}`, `frenchpath/scripts/lib/deferredLessons.mjs`, `frenchpath/vite.config.ts`, `frenchpath/src/lib/shell/{AppNav.svelte,chrome.svelte.ts}`, `frenchpath/src/lib/components/icons.ts`, `frenchpath/src/routes/{+layout.svelte,practice/+page.svelte}`, `frenchpath/messages/*.json`, `frenchpath/e2e/{app.e2e.ts,responsive-orientation.e2e.ts,accessibility.e2e.ts}`, `docs/spec/SPEC.md`.

#### Step 0.1: Additive IndexedDB v3 schema & repositories (`mistakes`, `practiceProgress`) (Size: M)
- Acceptance criteria:
  - `DB_VERSION` bumps `2 -> 3` in `db/schema.ts` and `db/db.ts`, adding `mistakes` (`keyPath: 'id'`, indexes `cefrLevel`, `lastMissedAt`) and `practiceProgress` (`keyPath: 'id'`, indexes `kind`, `cefrLevel`, `updatedAt`).
  - Typed repositories (`mistakesRepo`, `practiceProgressRepo`) support atomic read/write, upsert, list, and delete without breaking existing v1/v2 upgrade paths.
  - `db.spec.ts` verifies v1 -> v3 and v2 -> v3 upgrades preserve every existing store record untouched.
- Verification command: `npm run test:unit -- --run src/lib/db/db.spec.ts src/lib/db/repositories.spec.ts`
- Files likely touched: `frenchpath/src/lib/db/schema.ts`, `frenchpath/src/lib/db/db.ts`, `frenchpath/src/lib/db/index.ts`, `frenchpath/src/lib/db/repositories/mistakes.ts`, `frenchpath/src/lib/db/repositories/practiceProgress.ts`, `frenchpath/src/lib/db/db.spec.ts`, `frenchpath/src/lib/db/repositories.spec.ts`
- Test seams: `fake-indexeddb` upgrade tests in `db.spec.ts`; repository CRUD tests in `repositories.spec.ts`.
- Blocked by: none

#### Step 0.2: Backup v4 schema, `v3 -> v4` migration, future-date guard & ADR-9 sync merge (Size: M)
- Acceptance criteria:
  - `CURRENT_BACKUP_VERSION` bumps `3 -> 4` with Zod schemas and strict row ceilings (`mistakes <= 2_000`, `practiceProgress <= 5_000`) plus unique primary-key checks in `backupSchema.ts`; `backup.ts` wires `STORES`, `hasDataToLose`, `readAllStores`, `writeAllStores`.
  - `migrations.ts` upgrades v1, v2, and v3 backups deterministically to v4 (`mistakes: []`, `practiceProgress: []`) in canonical key order while rejecting integer `schemaVersion > 4` with `backup_version_unsupported`.
  - `mergeFile.ts` validates `mistakes` & `practiceProgress` timestamps/dateKeys in `assertNoFutureDates()`; `merge.ts` merges `practiceProgress` monotonically (ADR-9) and `mistakes` by latest activity idempotently.
- Verification command: `npm run test:unit -- --run src/lib/pwa/backupSchema.spec.ts src/lib/pwa/migrations.spec.ts src/lib/pwa/backup.spec.ts src/lib/pwa/merge.spec.ts src/lib/sync/mergeFile.spec.ts`
- Files likely touched: `frenchpath/src/lib/pwa/backupSchema.ts`, `frenchpath/src/lib/pwa/backupSchema.spec.ts`, `frenchpath/src/lib/pwa/migrations.ts`, `frenchpath/src/lib/pwa/migrations.spec.ts`, `frenchpath/src/lib/pwa/backup.ts`, `frenchpath/src/lib/pwa/backup.spec.ts`, `frenchpath/src/lib/pwa/merge.ts`, `frenchpath/src/lib/pwa/merge.spec.ts`, `frenchpath/src/lib/sync/mergeFile.ts`, `frenchpath/src/lib/sync/mergeFile.spec.ts`
- Test seams: Pure schema/migration/merge Node specs + validate-before-destroy atomic restore specs.
- Blocked by: Step 0.1

#### Step 0.3: Generalized deferred content precache guard & session-route update hold (Size: S)
- Acceptance criteria:
  - `deferredLessons.mjs` + `vite.config.ts` strip future `content/verbs/`, `content/faux-amis/`, `content/dialogues/` (non-manifest), and `audioManifestData` chunks from initial precache so `MAX_PRECACHE_BYTES` stays green.
  - `updatePrompt.ts` adds `'/practice/dialogues/'` and supports active-drill suppression (`holdUpdateForActiveDrill` in `chrome.svelte.ts`).
  - Unit tests cover all deferred patterns and session-route update holding.
- Verification command: `npm run test:unit -- --run src/lib/pwa/deferredLessons.spec.ts src/lib/pwa/warmLessons.spec.ts src/lib/pwa/updatePrompt.spec.ts`
- Files likely touched: `frenchpath/scripts/lib/deferredLessons.mjs`, `frenchpath/vite.config.ts`, `frenchpath/src/lib/pwa/updatePrompt.ts`, `frenchpath/src/lib/pwa/updatePrompt.spec.ts`, `frenchpath/src/lib/shell/chrome.svelte.ts`, `frenchpath/src/lib/pwa/deferredLessons.spec.ts`
- Test seams: `deferredLessons.spec.ts`, `warmLessons.spec.ts`, `updatePrompt.spec.ts`.
- Blocked by: none

#### Step 0.4: 5th primary `/practice` navigation tab & Riviera Practice Hub shell (Size: M)
- Acceptance criteria:
  - `AppNav.svelte` and `+layout.svelte` add `/practice` as the 5th primary tab (`Path`, `Review`, `Practice`, `Progress`, `Settings`), active across `/practice`, `/practice/*`, and `/lexicon`, with `>= 44px` touch targets across 320px portrait, short-landscape 64px left rail (`overflow-y: auto` safety fallback), and desktop top bar across all 13 locales.
  - `/practice/+page.svelte` implements the Riviera & Terracotta studio hub linking live `/lexicon` (`Lexique`) and clearly labelled upcoming studios (Verbs, Mistakes/Faux-Amis, Dialogues) with live tabular counts (`learned cards`, `unresolved mistakes`, `practice drills`), skeleton loading, and localized error recovery.
  - All 13 Paraglide locale files (`messages/*.json`) pass `localeCoverage.spec.ts`; `SPEC.md` and Playwright E2E (incl. `accessibility.e2e.ts` and `responsive-orientation.e2e.ts`) are green.
- Verification command: `npm run spec:validate && npm run check && npm run lint && npm run test:unit -- --run && npm run vercel-build && $env:PORT='4174'; npm run test:e2e -- e2e/app.e2e.ts e2e/responsive-orientation.e2e.ts e2e/accessibility.e2e.ts e2e/i18n-locales.e2e.ts`
- Files likely touched: `frenchpath/src/lib/components/icons.ts`, `frenchpath/src/lib/shell/AppNav.svelte`, `frenchpath/src/routes/+layout.svelte`, `frenchpath/src/routes/practice/+page.svelte`, `frenchpath/messages/*.json`, `frenchpath/e2e/responsive-orientation.e2e.ts`, `frenchpath/e2e/accessibility.e2e.ts`, `docs/spec/SPEC.md`
- Test seams: `localeCoverage.spec.ts`, Playwright responsive orientation + 13-locale walk + axe-core WCAG 2.1 AA.
- Blocked by: Step 0.2, Step 0.3

---

### Phase 1 (Wave 1): Studio-Quality Offline French Audio (`CAP-TTS`)

Verified when: Build-time Kokoro-82M (`ff_siwis`) + Piper male voice generates content-addressed 48 kbps mono `.mp3` clips + manifest (`audioManifestData.json`), `tts.ts` plays `/audio/*` first with silent OS TTS fallback, `ShadowingPlayer` syncs with audio playback time, Settings exposes per-CEFR offline audio pack downloads in `fp-audio-packs` Cache Storage, and `verify:dist` enforces that `/audio/*` never leaks into SW precache.

#### Step 1.1: Build-time Kokoro-82M + Piper audio generator & SHA-256-pinned fetcher (Size: M)
- Acceptance criteria:
  - `scripts/generate-audio.py` extracts normalized French utterances across all 58 packs & 4 exams, synthesizes content-addressed 48 kbps mono `.mp3` clips (`f_<hash16>.mp3` / `m_<hash16>.mp3`), and emits `src/lib/audio/audioManifestData.json` with clip durations and CEFR grouping.
  - `static/audio/` is gitignored; `scripts/fetch-audio-pack.mjs` downloads and verifies the SHA-256-pinned release archive into `static/audio/`.
  - `vercel.json` / `static/_headers` cache `/audio/*` immutably and `verify-dist.mjs` asserts 0 `/audio/` entries in `sw.js` precache.
- Verification command: `npm run test:unit -- --run src/lib/security/headers.spec.ts && npm run verify:dist`
- Files likely touched: `frenchpath/scripts/generate-audio.py`, `frenchpath/scripts/fetch-audio-pack.mjs`, `frenchpath/scripts/verify-dist.mjs`, `frenchpath/src/lib/audio/audioManifest.ts`, `frenchpath/.gitignore`, `frenchpath/package.json`, `frenchpath/vercel.json`, `frenchpath/static/_headers`, `frenchpath/src/lib/security/headers.spec.ts`
- Test seams: `headers.spec.ts`, `verify-dist.mjs`, `fetch-audio-pack.mjs`.
- Blocked by: Step 0.3

#### Step 1.2: Audio-first playback engine in `tts.ts` & `ShadowingPlayer` sync (Size: M)
- Acceptance criteria:
  - `tts.ts` plays studio `/audio/<key>.mp3` (from `fp-audio-packs` or same-origin) honoring `audioSpeed` (`0.75-1.25x`), `voice` (`female`/`male`), and `onEnd`, with silent fallback to OS TTS when offline & uncached.
  - `hasFrenchVoice()` returns `true` when studio audio is reachable or cached, removing false missing-voice banners on Android phones lacking OS French packs.
  - `ShadowingPlayer.svelte` syncs word highlights via `currentTime / duration` weighted by token length and cleans up cleanly on stop/unmount.
- Verification command: `npm run test:unit -- --run src/lib/audio/tts.spec.ts && $env:PORT='4174'; npm run test:e2e -- e2e/tts.e2e.ts`
- Files likely touched: `frenchpath/src/lib/audio/tts.ts`, `frenchpath/src/lib/audio/tts.spec.ts`, `frenchpath/src/lib/audio/audioManifest.ts`, `frenchpath/src/lib/lesson/ShadowingPlayer.svelte`, `frenchpath/e2e/tts.e2e.ts`
- Test seams: `tts.spec.ts`, `e2e/tts.e2e.ts`.
- Blocked by: Step 1.1

#### Step 1.3: Per-CEFR offline audio pack downloader in Settings & cache hygiene (Size: M)
- Acceptance criteria:
  - `audioSource.ts` downloads, caches (in dedicated `fp-audio-packs` Cache Storage), reports progress, and removes per-CEFR audio packs (`A1`, `A2`, `B1`, `B2`, `C1`, `Exams`) with concurrent-download deduplication and byte ceilings.
  - `AudioAppearanceSection.svelte` exposes per-level download/remove stoneware rows; `wipeLocalData.ts` deletes `fp-audio-packs` on Reset; `vite.config.ts` raises `frenchpath-audio` `maxEntries` to `1500`.
- Verification command: `npm run test:unit -- --run src/lib/audio/audioSource.spec.ts src/lib/pwa/wipeLocalData.spec.ts && $env:PORT='4174'; npm run test:e2e -- e2e/settings.e2e.ts`
- Files likely touched: `frenchpath/src/lib/audio/audioSource.ts`, `frenchpath/src/lib/audio/audioSource.spec.ts`, `frenchpath/src/lib/settings/AudioAppearanceSection.svelte`, `frenchpath/src/lib/pwa/wipeLocalData.ts`, `frenchpath/src/lib/pwa/wipeLocalData.spec.ts`, `frenchpath/vite.config.ts`, `frenchpath/messages/*.json`, `docs/spec/SPEC.md`
- Test seams: `audioSource.spec.ts`, `wipeLocalData.spec.ts`, `e2e/settings.e2e.ts`.
- Blocked by: Step 1.2

---

### Phase 2 (Wave 2): Interactive Verb Conjugation & Grammar Trainer (`/practice/verbs`)

Verified when: 60 curated A1-C1 verbs across 7 DELF/DALF tenses validate clean with 0 `content:proofread` flags, export into `content:export-review` and `docs/proofread-signoff.json`, render master-detail Reference Tables and focused `max-w-2xl` Drills at `/practice/verbs`, persist mastery in `practiceProgress`, and award daily-capped XP/streak (`10 XP`, max `30 XP/day` across Practice).

#### Step 2.1: Curated 60-verb x 7-tense schema, data pack & proofread/validator integration (Size: M)
- Acceptance criteria:
  - Zod schema (`src/content/verbs/schema.ts`) and deferred `src/content/verbs/verbs.json` hold 60 high-frequency French verbs across 7 tenses (`present`, `passe_compose`, `imparfait`, `futur_simple`, `conditionnel`, `subjonctif`, `imperatif`), tagged by CEFR band (`A1-C1`), auxiliary (`avoir`/`etre`), 12-language glosses, and Hindi/English contrastive grammar notes.
  - `validate-content.ts`, `proofread-report.ts`, `export-review-packets.ts`, `validate-spec.ts`, and `docs/proofread-signoff.json` validate and track `practicePacks.verbs` under Invariant 5.
- Verification command: `npm run content:validate && npm run content:proofread && npm run spec:validate`
- Files likely touched: `frenchpath/src/content/verbs/schema.ts`, `frenchpath/src/content/verbs/verbs.json`, `frenchpath/scripts/validate-content.ts`, `frenchpath/scripts/proofread-report.ts`, `frenchpath/scripts/export-review-packets.ts`, `frenchpath/scripts/validate-spec.ts`, `docs/proofread-signoff.json`
- Test seams: `content:validate`, `content:proofread`, `content.spec.ts`.
- Blocked by: Step 0.3

#### Step 2.2: Pure verb drill engine & daily-capped Practice XP/streak helper (Size: S)
- Acceptance criteria:
  - `verbEngine.ts` selects 8-item adaptive drills prioritized by lowest mastery in `practiceProgress` and grades answers via `normalizeAnswer` (handling elisions).
  - `practiceXp.ts` commits `practiceProgress`, `stats`, and `streak` in one `writeAtomically` transaction (`10 XP` verb drill / `15 XP` dialogue, once per `refId` per calendar day, capped at `30 XP/day`, zero FSRS writes).
- Verification command: `npm run test:unit -- --run src/lib/practice/verbEngine.spec.ts src/lib/practice/practiceXp.spec.ts`
- Files likely touched: `frenchpath/src/lib/practice/verbEngine.ts`, `frenchpath/src/lib/practice/verbEngine.spec.ts`, `frenchpath/src/lib/practice/practiceXp.ts`, `frenchpath/src/lib/practice/practiceXp.spec.ts`
- Test seams: `verbEngine.spec.ts`, `practiceXp.spec.ts`.
- Blocked by: Step 0.1, Step 2.1

#### Step 2.3: `/practice/verbs` UI (Master-Detail Reference + Focused Drill + Accent Bar + Audio) (Size: M)
- Acceptance criteria:
  - `/practice/verbs` renders a desktop master-detail Reference workbench (inline mobile disclosure, open CEFR filters defaulting to learner level, studio audio per form) and a centered `max-w-2xl` Drill stage reusing `FrenchAccentBar`, `ExitGuard`, and `shellChrome.holdUpdateForActiveDrill`.
  - Activate Verbs studio card on `/practice` with live mastered verb-tense figure; add `e2e/practice-verbs.e2e.ts` covering drill completion, daily XP cap, and axe WCAG 2.1 AA.
- Verification command: `npm run check && npm run lint && $env:PORT='4174'; npm run test:e2e -- e2e/practice-verbs.e2e.ts`
- Files likely touched: `frenchpath/src/routes/practice/verbs/+page.svelte`, `frenchpath/src/routes/practice/+page.svelte`, `frenchpath/messages/*.json`, `frenchpath/e2e/practice-verbs.e2e.ts`, `docs/spec/SPEC.md`
- Test seams: `e2e/practice-verbs.e2e.ts`.
- Blocked by: Step 0.4, Step 2.2

---

### Phase 3 (Wave 3): Mistake & Faux-Amis Notebook (`/practice/mistakes`)

Verified when: Missed lesson/checkpoint exercises and triggered writing-rubric hints record automatically into `mistakes`; `/practice/mistakes` surfaces Active Mistakes (inline one-tap retry-to-clear, `0 XP`, zero FSRS writes), SRS Leeches, and ~45 curated French/English/Hindi Faux-Amis merged with pack `fauxAmi` cards.

#### Step 3.1: Curated ~45 Faux-Amis bank & validator/proofread wiring (Size: S)
- Acceptance criteria:
  - `src/content/faux-amis/fauxAmis.json` (Zod-validated, deferred chunk) defines ~45 French/English/Hindi false friends with `trapMeaning`, 12-language `trueMeaning`, contrastive note, and French example.
  - `fauxAmis.ts` merges curated entries with pack `card.fauxAmi === true` cards; `validate-content.ts`, `proofread-report.ts`, `export-review-packets.ts`, and `docs/proofread-signoff.json` track `practicePacks.fauxAmis` under Invariant 5.
- Verification command: `npm run content:validate && npm run content:proofread && npm run test:unit -- --run src/lib/practice/fauxAmis.spec.ts`
- Files likely touched: `frenchpath/src/content/faux-amis/schema.ts`, `frenchpath/src/content/faux-amis/fauxAmis.json`, `frenchpath/src/lib/practice/fauxAmis.ts`, `frenchpath/src/lib/practice/fauxAmis.spec.ts`, `frenchpath/scripts/validate-content.ts`, `frenchpath/scripts/proofread-report.ts`, `frenchpath/scripts/export-review-packets.ts`, `docs/proofread-signoff.json`
- Test seams: `fauxAmis.spec.ts`, `content:validate`, `content:proofread`.
- Blocked by: Step 0.3

#### Step 3.2: Automatic mistake & rubric-hit capture from lessons and checkpoints (Size: S)
- Acceptance criteria:
  - `mistakesService.ts` upserts missed exercises (`missCount`, `rubricRuleIds`, `lastMissedAt`, `resolvedAt: null`, capped at `1_000` rows) and resolves them on clean retry without touching `srsCards` or `stats`.
  - `learn/[unitId]/+page.svelte` and `checkpoint/[groupId]/+page.svelte` call `recordExerciseMistake()` non-blockingly on wrong submissions.
- Verification command: `npm run test:unit -- --run src/lib/practice/mistakesService.spec.ts`
- Files likely touched: `frenchpath/src/lib/practice/mistakesService.ts`, `frenchpath/src/lib/practice/mistakesService.spec.ts`, `frenchpath/src/routes/learn/[unitId]/+page.svelte`, `frenchpath/src/routes/checkpoint/[groupId]/+page.svelte`
- Test seams: `mistakesService.spec.ts`.
- Blocked by: Step 0.1

#### Step 3.3: `/practice/mistakes` Notebook UI (Mistakes Retry + SRS Leeches + Faux-Amis) (Size: M)
- Acceptance criteria:
  - `/practice/mistakes` renders accessible `tablist` (`Active Mistakes`, `Tricky / Leeches`, `Faux-Amis`) with inline exercise retry-to-clear (`0 XP`, zero FSRS writes), Olive empty state, and Clay-Crimson vs Olive Faux-Amis contrastive cards.
  - Activate Notebook card + unresolved badge on `/practice` and link from `MemoryHealthCard.svelte` on `/progress`; verify end-to-end in `e2e/practice-mistakes.e2e.ts`.
- Verification command: `npm run check && npm run lint && $env:PORT='4174'; npm run test:e2e -- e2e/practice-mistakes.e2e.ts`
- Files likely touched: `frenchpath/src/routes/practice/mistakes/+page.svelte`, `frenchpath/src/routes/practice/+page.svelte`, `frenchpath/src/lib/gamification/MemoryHealthCard.svelte`, `frenchpath/messages/*.json`, `frenchpath/e2e/practice-mistakes.e2e.ts`, `docs/spec/SPEC.md`
- Test seams: `e2e/practice-mistakes.e2e.ts`.
- Blocked by: Step 0.4, Step 3.1, Step 3.2

---

### Phase 4 (Wave 4): Scripted French Dialogues & DELF Oral Immersion (`/practice/dialogues`)

Verified when: 15 curated branching dialogues (3 per level A1-C1, including DELF A2/B1/B2 & DALF C1 oral roleplays) pass `content:validate` + `content:proofread` (0 flags), ship dual-voice (`ff_siwis` + Piper male) audio, support `GlossText` tap-to-gloss, `1-3` shortcuts, inline shadowing/speaking, and daily-capped `15 XP` + streak.

#### Step 4.1: Dialogue schema, 15 A1-C1 branching scenarios & dual-voice audio hook (Size: M)
- Acceptance criteria:
  - `src/content/dialogues/schema.ts`, `manifest.json`, and 15 deferred `*.json` scenarios pass DAG acyclicity, valid target IDs, and 0 `content:proofread` flags, tracked under `practicePacks.dialogues` in `docs/proofread-signoff.json`.
  - `generate-audio.py` generates Kokoro female and Piper male clips for all dialogue turns.
- Verification command: `npm run content:validate && npm run content:proofread && npm run spec:validate`
- Files likely touched: `frenchpath/src/content/dialogues/schema.ts`, `frenchpath/src/content/dialogues/manifest.json`, `frenchpath/src/content/dialogues/*.json`, `frenchpath/scripts/generate-audio.py`, `frenchpath/scripts/validate-content.ts`, `frenchpath/scripts/proofread-report.ts`, `frenchpath/scripts/export-review-packets.ts`, `docs/proofread-signoff.json`
- Test seams: `content:validate`, `content:proofread`.
- Blocked by: Step 0.3, Step 1.1

#### Step 4.2: Pure dialogue state engine & lazy loader (Size: S)
- Acceptance criteria:
  - `dialogueEngine.ts` steps turns deterministically, grades register choices (`optimal`/`acceptable`/`off_register`), and saves completion via `practiceXp.ts` (`15 XP`, daily-capped).
  - `dialogueLoader.ts` lazily imports scenarios with retry-safe error recovery.
- Verification command: `npm run test:unit -- --run src/lib/practice/dialogueEngine.spec.ts`
- Files likely touched: `frenchpath/src/lib/practice/dialogueEngine.ts`, `frenchpath/src/lib/practice/dialogueEngine.spec.ts`, `frenchpath/src/lib/practice/dialogueLoader.ts`
- Test seams: `dialogueEngine.spec.ts`.
- Blocked by: Step 2.2, Step 4.1

#### Step 4.3: `/practice/dialogues` index & `/practice/dialogues/[slug]` runner (Size: M)
- Acceptance criteria:
  - `/practice/dialogues` filters scenarios by CEFR band (defaulting to learner level) and DELF Oral tag; `/practice/dialogues/[slug]` renders the `max-w-2xl` script stage with dual-voice audio, `GlossText`, `1-3` shortcuts, inline `ShadowingPlayer` + `RecordCompare`, and `ExitGuard`.
  - Verify full completion, offline deep-link reload, XP replay cap, and axe WCAG 2.1 AA in `e2e/practice-dialogues.e2e.ts`.
- Verification command: `npm run check && npm run lint && $env:PORT='4174'; npm run test:e2e -- e2e/practice-dialogues.e2e.ts e2e/deep-link.e2e.ts`
- Files likely touched: `frenchpath/src/routes/practice/dialogues/+page.svelte`, `frenchpath/src/routes/practice/dialogues/[slug]/+page.svelte`, `frenchpath/src/routes/practice/+page.svelte`, `frenchpath/messages/*.json`, `frenchpath/e2e/practice-dialogues.e2e.ts`, `docs/spec/SPEC.md`
- Test seams: `e2e/practice-dialogues.e2e.ts`, `e2e/deep-link.e2e.ts`.
- Blocked by: Step 0.4, Step 1.2, Step 4.2

---

### Phase 5 (Wave 5): Whisper-tiny ONNX ASR Upgrade & CSP `'unsafe-eval'` Removal (`CAP-SPEAK`, Invariant 4)

Verified when: `vosk-browser` is removed; self-hosted `onnxruntime-web` under `/models/ort/` + quantized Whisper-tiny ONNX (`int8`, ~42 MB) runs in a same-origin module Worker under `script-src 'self' 'wasm-unsafe-eval'` and `worker-src 'self'`; legacy `fp-asr-model` Vosk cache is reclaimed automatically; and real-CSP Playwright E2E passes with 0 violations.

#### Step 5.1: Empirical `'wasm-unsafe-eval'` spike, self-hosted `/models/ort/` & Whisper Worker (Size: M)
- Acceptance criteria:
  - Pin quantized Whisper-tiny ONNX (`int8`, ~42 MB) in `modelManifest.ts` and `scripts/fetch-whisper-model.mjs`; place self-hosted ORT WASM binaries under `static/models/ort/` (inheriting `globIgnores: ['**/models/**']` and immutable `/models/*` headers).
  - Implement `whisperDecode.ts` (80-bin mel spectrogram + forced `<|fr|>` greedy decoding returning `{ word, conf }[]`) and ES module `asr.worker.ts`, empirically verified under `'wasm-unsafe-eval'` only.
- Verification command: `npm run test:unit -- --run src/lib/speech/whisperDecode.spec.ts src/lib/speech/modelSource.spec.ts`
- Files likely touched: `frenchpath/package.json`, `frenchpath/scripts/fetch-whisper-model.mjs`, `frenchpath/src/lib/speech/modelManifest.ts`, `frenchpath/src/lib/speech/whisperDecode.ts`, `frenchpath/src/lib/speech/whisperDecode.spec.ts`, `frenchpath/src/lib/speech/asr.worker.ts`
- Test seams: `whisperDecode.spec.ts`, `modelSource.spec.ts`, real-CSP browser probe.
- Blocked by: Step 0.3

#### Step 5.2: Swap `asr.ts` & `modelSource.ts`, drop `vosk-browser` & reclaim Vosk cache (Size: M)
- Acceptance criteria:
  - Swap `asr.ts` to `asr.worker.ts` preserving `scorePronunciation()` and `VITE_E2E` restriction (`bundleHygiene.spec.ts`).
  - `modelSource.ts` stores Whisper + ORT WASM atomically in `fp-asr-whisper-v1`, deletes legacy `fp-asr-model` Vosk cache, and updates `wipeLocalData.ts` + `verify-dist.mjs`.
- Verification command: `npm run test:unit -- --run src/lib/speech/asr.spec.ts src/lib/speech/score.spec.ts src/lib/speech/modelSource.spec.ts src/lib/security/bundleHygiene.spec.ts && npm run vercel-build`
- Files likely touched: `frenchpath/src/lib/speech/asr.ts`, `frenchpath/src/lib/speech/asr.spec.ts`, `frenchpath/src/lib/speech/modelSource.ts`, `frenchpath/src/lib/speech/modelSource.spec.ts`, `frenchpath/src/lib/pwa/wipeLocalData.ts`, `frenchpath/scripts/verify-dist.mjs`, `frenchpath/package.json`
- Test seams: `asr.spec.ts`, `score.spec.ts`, `modelSource.spec.ts`, `bundleHygiene.spec.ts`, `verify:dist`.
- Blocked by: Step 5.1

#### Step 5.3: Lock `'wasm-unsafe-eval'` CSP parity (Web + Tauri) & SPEC Invariant 4 sign-off (Size: S)
- Acceptance criteria:
  - Update `svelte.config.js` and `src-tauri/tauri.conf.json` to `'script-src': ['self', 'wasm-unsafe-eval']` and `'worker-src': ['self']`; enforce in `headers.spec.ts` and `nativeSandbox.spec.ts`.
  - Pass full Playwright Tier-1 + Tier-2 matrix (`test:e2e:full`) with 0 CSP violations and sync `SPEC.md` §3/§4/§5/§8/§11 after explicit human §3 sign-off.
- Verification command: `npm run spec:validate && npm run check && npm run lint && npm run test:unit -- --run && $env:PORT='4174'; npm run test:e2e:full`
- Files likely touched: `frenchpath/svelte.config.js`, `frenchpath/src-tauri/tauri.conf.json`, `frenchpath/src/lib/security/headers.spec.ts`, `frenchpath/src/lib/security/nativeSandbox.spec.ts`, `frenchpath/e2e/speak.e2e.ts`, `frenchpath/e2e/csp-blob.e2e.ts`, `docs/spec/SPEC.md`
- Test seams: `headers.spec.ts`, `nativeSandbox.spec.ts`, `test:e2e:full`.
- Blocked by: Step 5.2

---

## Decision log

| Decision | Chosen option | Why |
|---|---|---|
| D1 — Track | Learner experience & pedagogy (all 5 pillars) | Strengthens the daily offline French learning loop on top of a solid `v1.0.0-beta.3` foundation. |
| D2 — Release track | Post-`v1.0.0` (`v1.1`) multi-wave vertical slices | Keeps `v1.0.0` GA proofreads and phone QA unblocked while shipping each pillar cleanly. |
| D3 — Navigation | 5th primary `Practice` tab (`/practice`) | Unifies Lexicon, Verbs, Mistakes/Faux-Amis, and Dialogues inside a hardened 3-tier 5-tab shell. |
| D4 — Persistence | One additive bump: `DB_VERSION 2 -> 3`, `CURRENT_BACKUP_VERSION 3 -> 4` (`mistakes`, `practiceProgress`) | Clean indexed storage with strict Zod ceilings, future-date skew checks, and ADR-9 monotonic merge. |
| D5 — Precache budget | Generalize `deferredLessons.mjs` to defer practice packs & `audioManifestData` | Current precache only has `~669 KiB` headroom; deferring keeps 4G first install lean and `verify:dist` green. |
| D6 — Audio delivery | Content-addressed build-time Kokoro-82M (`ff_siwis`) + Piper male `.mp3` clips in gitignored `static/audio/`, SHA-256 release archive + per-CEFR Settings cache | Zero runtime AI (Invariant 2), zero Git bloat, universal iOS/Android/desktop playback, deduplicated utterances. |
| D7 — ASR & CSP | Replace Vosk with self-hosted `onnxruntime-web` under `/models/ort/` + quantized Whisper-tiny ONNX (~42 MB) | Matches ~41 MB footprint, improves French accuracy, and removes `'unsafe-eval'` -> `'wasm-unsafe-eval'` (Invariant 4). |
| D8 — Practice XP | Daily-capped XP (`10 XP` verb drill, `15 XP` dialogue, `30 XP/day` cap); `0 XP` & zero FSRS mutation for Mistakes/Faux-Amis | Rewards real study without XP farming or corrupting FSRS schedules. |
| D9 — Content sizing | Open CEFR filters (defaulting to learner level): 60 verbs x 7 tenses, ~45 curated Faux-Amis, 15 branching dialogues (3/level) | Matches `/lexicon` open reference ergonomics and compensates for only 9 `fauxAmi` cards in existing packs. |
| D10 — Impeccable drift | Leave stale `.impeccable/design.json` untouched; build strictly on `DESIGN.md` + `tokens.css` (ADR-11 Riviera & Terracotta) | Follows `impeccable` no-side-effect drift rule while enforcing ADR-11 color, typography, and 7-state standards. |

---

## Not yet specified

- **Phase 1 (Wave 1):** Exact GitHub Release URL and SHA-256 checksum for `frenchpath-audio-v1.tar.gz` (computed once `scripts/generate-audio.py` runs and archive is uploaded) + Piper French male voice license audit (`fr_FR-tom-medium` vs `fr_FR-upmc-medium`).
- **Phase 5 (Wave 5):** Fog — exact `onnxruntime-web` version, quantized Whisper-tiny ONNX checkpoint, and real-browser latency/CSP probe under `'wasm-unsafe-eval'` (resolved empirically at Step 5.1 pickup) + explicit human sign-off before editing `SPEC.md` §3 Invariant 4.

---

## Always / Never

- **Always:** Enforce SPEC §3 invariants (zero backend/accounts, zero runtime generative AI, `default-src 'self'` CSP, Invariant-5 `beta` proofread gate, WCAG 2.1 AA + `>= 44px` touch targets); keep precache `< 4,394.5 KiB`; keep `vercel.json`/`_headers` and web/Tauri CSP in parity; sync `SPEC.md` and `memory.md` as DoD.
- **Never:** Block `v1.0.0` GA proofreads/phone QA; commit `.mp3`/`.onnx`/`.wasm` binaries to Git or SW precache; mutate FSRS schedules from `/practice`; silently edit `.impeccable/design.json`; mix SvelteKit 3 / `ts-fsrs` 6 migrations into feature waves.

---

## Progress

| Phase | Status | Branch / PR |
|---|---|---|
| Phase 0 (Wave 0): Data Engine v3, Backup/Sync v4, Deferred Guard & Live `/practice` Hub | done (local branch, awaiting commit/PR) | `feat/v1-1-wave-0-foundation` |
| Phase 1 (Wave 1): Studio Offline French Audio (`CAP-TTS`) | pending | — |
| Phase 2 (Wave 2): Verb Conjugation & Grammar Trainer (`/practice/verbs`) | pending | — |
| Phase 3 (Wave 3): Mistake Notebook (`/practice/mistakes`) & Lexicon Faux-Amis | pending | — |
| Phase 4 (Wave 4): Scripted Dialogues & DELF Oral Immersion (`/practice/dialogues`) | pending | — |
| Phase 5 (Wave 5): Whisper-tiny ONNX ASR & CSP Hardening (`CAP-SPEAK`) | pending | — |

---

## Revision 2 (2026-12-28 — Post Multi-Lens Review & Impeccable Refinement)

Incorporates empirical findings from [plans/2026-12-22-wave0-and-v1-1-review/](2026-12-22-wave0-and-v1-1-review/facts.md) (`/adversarial-review`, `/security-and-hardening`, `/code-quality`, `/react-best-practices`, `/impeccable`):

1. **Wave 0 Live `/practice` Hub & Zero Vaporware (Implemented):**
   - Removed `"Studios in progress"` / `"Coming soon"` placeholder rows; each future wave (2, 3, 4) adds its studio card to `/practice` only when live.
   - Shipped a live, zero-FSRS **Quick Vocabulary Flashcard Drill** directly on `/practice` (`src/lib/practice/practiceSnapshot.ts` + `FlipReviewCard`), prioritizing tricky learned cards and falling back to 8 A1 Unit 1 starter cards on Day 1, while wiring `shellChrome.hideNav` and `shellChrome.holdUpdateForActiveDrill`.
   - Added inline `/practice` lexicon search, dynamic `cardCount` in `src/content/manifest.json` (removing hardcoded `748`), URL-persisted `/lexicon` filters (`?scope=all&level=A1&q=...`), Day-1 search auto-switch, WAI-ARIA `role="tablist"` keyboard navigation, `aria-live="polite"` counts, `"Reset filters"`, focus restoration on `"Show more"`, and in-place error retry.
   - Hardened `AppNav.svelte` for 5-tab Indic legibility (single-line ellipsis, no mid-word `overflow-wrap: anywhere`, icon + `sr-only` short-landscape rail) and Riviera & Terracotta browser surfaces (`color-scheme: light/dark`, `::selection`, `caret-color`, `scrollbar-color`, `text-underline-offset`, `.fp-skeleton`, `.fp-quote-fr`, non-hazard pen-nib `practice` icon).
   - Fixed CRDT tie-break commutativity, 3-way `rubricRuleIds` associativity (lexicographic sort before `.slice(0, 20)`), and `MergeSummary` (`newMistakes`, `newPractice`) in `merge.ts` + `DataPortabilitySection.svelte`, plus cursor-based `countActiveMistakes()` and `/practice` + `/lexicon` in `e2e/app.e2e.ts` CSP coverage.
2. **Wave 1 Refinements (Locked for Pickup):**
   - Keep `build/audio/` excluded from `build:cap` and `build:desktop` installers (opt-in on-demand CEFR downloads across Web, APK, and EXE so native installers stay ~60–65 MB rather than ~110 MB).
   - Guard `fp-audio-packs` Cache Storage downloads with `navigator.storage.estimate()` preflight and `isStorageQuotaError` rollback of partial level writes.
3. **Wave 2–4 UX Architecture Refinements (Locked for Pickup):**
   - **Wave 2 (`/practice/verbs`):** Hide `AppNav` + filters during active 8-item typed drills (`shellChrome.hideNav = true`); progressively disclose the 7 tenses on `<640px` (A1–A2 core tenses first, B1–C1 literary/subjunctive grouped cleanly) instead of a 12-pill wall; display explicit completion denominators.
   - **Wave 3 (`/practice/mistakes` + `/lexicon`):** Keep `/practice/mistakes` focused as an episodic **Error & Leech Recovery Queue** (celebrating Inbox Zero, opening multi-step exercises in a focused retry stage rather than nested cards), and place static contrastive `Faux-Amis` inside `/lexicon` with structural `[False friend]` / `[Actual meaning]` badges + icons (never red/green color alone).
   - **Wave 4 (`/practice/dialogues/[slug]`):** Cast `CharacterMira` and `CharacterLeo` stoneware medallions in Mumbai->Paris scenarios, sequence each turn cleanly (`Listen/Read -> Pick 1-3 Register Reply -> End-of-scene Shadow & Speak`), and display `"Daily Practice XP: {earned}/30 XP"` transparently on `/practice` and drill summaries.
4. **Wave 5 CSP Parity & ORT Threading Lock (Locked for Pickup):**
   - Step 5.3 must tighten `worker-src 'self'` across all four surfaces in lockstep: `frenchpath/svelte.config.js`, `frenchpath/src-tauri/tauri.conf.json`, `frenchpath/vercel.json`, and `frenchpath/static/_headers`.
   - Step 5.1 must lock `ort.env.wasm.numThreads = 1` and `ort.env.wasm.proxy = false` inside `asr.worker.ts` (since `COEP: require-corp` is absent and `worker-src 'self'` blocks `blob:` proxy workers), verified by a live Chromium Playwright speaking/worker boot check under production CSP headers, with explicit human sign-off before editing `SPEC.md` §3.
