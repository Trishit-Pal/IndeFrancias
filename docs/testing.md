# FrenchPath — Testing & Regression Guide

This document describes the full test suite, end-to-end user workflows, security regression
coverage, and what was implemented in the **regression test expansion** (June 2026). Use it
when adding features, reviewing PRs, or preparing a release.

**Quick run** (from `frenchpath/`):

```bash
npm run check && npm run lint
npm run test:unit -- --run    # see docs/spec/SPEC.md §5 for authoritative count
npm run test:e2e              # Tier-1 fast PR gate (desktop + mobile); set PORT=4174 if 4173 is taken
npm run test:e2e:matrix       # Tier-2 exhaustive boundary & fault matrix (5 domain suites, 35 runs)
npm run test:e2e:full         # Full Tier-1 + Tier-2 run (224 runs)
npm run content:proofread:launch  # A1/A2 launch gate only
```

---

## 1. Test architecture

FrenchPath uses a **domain-logic-heavy unit layer** plus **journey-based E2E** tests. There are
no Svelte component unit tests today; UI regressions are caught by Playwright `data-testid`
selectors and accessibility checks.

```
┌─────────────────────────────────────────────────────────────┐
│  Playwright E2E — production preview on :4173               │
│  app · backup · sync · speak · progression · checkpoint · …  │
└───────────────────────────┬─────────────────────────────────┘
                            │
┌───────────────────────────▼─────────────────────────────────┐
│  Vitest unit — Node env + fake-indexeddb                    │
│  db · pwa/backup+merge · srs+optimizer · sync · speech · lesson │
└───────────────────────────┬─────────────────────────────────┘
                            │
┌───────────────────────────▼─────────────────────────────────┐
│  CI content gates — content:validate · content:proofread:launch (A1/A2) │
│  Full content:proofread (58 units) — CI report only (continue-on-error) │
└─────────────────────────────────────────────────────────────┘
```

| Layer | Tool | Config | Count |
|-------|------|--------|-------|
| Unit | Vitest 5 | `vite.config.ts` → `test.projects[server]` | Authoritative count in [SPEC.md §5](./spec/SPEC.md#5-architecture-overview) |
| E2E | Playwright | `playwright.config.ts` → `**/*.e2e.ts` | Authoritative count in [SPEC.md §5](./spec/SPEC.md#5-architecture-overview) |
| Setup | `fake-indexeddb` | `src/tests/setup.ts` | Polyfills IndexedDB in Node |

E2E always runs against a **production build** (`npm run build && npm run preview` on port 4173),
matching real PWA/service-worker behaviour.

### Content gates (CI)

| Command | Scope | Blocks merge? |
|---------|-------|-----------------|
| `content:validate` | All 58 units | Yes |
| `content:proofread:launch` | A1/A2 (24 units) | Yes |
| `content:proofread` | All 58 units | No — informational report for B1–C1 template flags |

See [content-curation.md](./content-curation.md) for launch vs full proofread and the B1–C1 curation workflow.

---

## Performance baseline

Measure bundle and precache size after substantive frontend changes:

```bash
cd frenchpath
npm run analyze          # writes build/stats.html (gzip sizes)
npm run build            # note precache entry count in build log
```

**Baseline (June 2026, post performance pass):**

| Metric | Value |
|--------|-------|
| PWA precache (install) | ~112 entries / ~1.8 MiB (full app + lesson chunks) |
| Home route chunk (`nodes/2`) | ~5.2 KiB gzip |
| `vendor-3d` chunk | Isolated via `manualChunks`; celebration lazy-loads it |
| Lazy chunks | Runtime `CacheFirst` on `/_app/immutable/chunks/` after first visit |
| Home IDB reads | Parallel `Promise.all` batch |

Re-run `npm run analyze` after bundle changes and compare `build/stats.html`.

---

## 2. End-to-end user workflows

Reference apps used when designing journeys: **Duolingo** (path + streak + daily goal),
**Anki** (FSRS review + portable backup), **Memrise** (vocab cards), **Babbel** (CEFR units +
exam prep).

### 2.1 First visit → onboarded learner

| Step | Route / action | Data mutation |
|------|----------------|---------------|
| 1 | Load `/` — PWA shell, service worker registers | — |
| 2 | `settings.onboarded === false` → `Onboarding.svelte` | — |
| 3 | Tap onboarding CTA | `settings.onboarded = true`, `ensurePersistence()` |
| 4 | Home loads path map, streak, due count, unit cards | Read from IndexedDB |

**E2E:** onboarding dismissed in `gotoHome()` helper; reset flow asserts onboarding returns.

### 2.2 Complete a lesson

| Step | Action | Data mutation |
|------|--------|---------------|
| 1 | Tap available unit → `/learn/[unitId]` | — |
| 2 | Lock check (`isUnitLocked`) | — |
| 3 | Intro (bridge markdown, vocab, RecordCompare) | — |
| 4 | Exercise loop: answer → Check → feedback → Continue | — |
| 5 | Last exercise → `completeLesson()` | `progress`, `srsCards` (seed), `stats`, `streak`, `skillProfile` (if score ≥ 60%) |
| 6 | Summary + “Review now” CTA | `ensurePersistence()` |

**Invariants tested:**

- XP awarded only on **improvement delta** (`bestCorrect`) — replay shows “no new XP”
- SRS cards seeded once per vocab item (idempotent on replay)
- Skill profiles **not** updated when score &lt; 60%

**E2E:** `app.e2e.ts` (complete lesson, persistence reload, SRS review, replay anti-farm).

### 2.3 FSRS review session

| Step | Action | Data mutation |
|------|--------|---------------|
| 1 | Home due badge or `/review` | — |
| 2 | `getReviewQueue(20)` — cap 20 cards/session | — |
| 3 | Reveal → grade (again / hard / good / easy) | — |
| 4 | `recordReview()` | `srsCards`, `reviewLog` (append), `stats` (+5 XP), `streak` |

**E2E:** `app.e2e.ts` (review grading), `review.e2e.ts` (empty state, due badge).

### 2.4 Progress dashboard

| Step | Route | Reads |
|------|-------|-------|
| 1 | `/progress` | streak, today XP, completed lessons, due forecast, 7-day chart, skill bars |

**E2E:** CSP smoke visit only (`app.e2e.ts`); metrics not yet asserted in E2E.

### 2.5 Settings, backup, reset

| Step | Action | Data mutation |
|------|--------|---------------|
| 1 | Change language / theme / retention / daily goal / reduce motion | `settings` |
| 2 | **Export backup** | Download JSON with SHA-256 checksum; `localStorage` last-export timestamp |
| 3 | **Import backup** | Preview → confirm → validate → **then** clear all 7 stores + write |
| 4 | **Reset all progress** | `deleteDB('frenchpath')` → reload |

**Backup import order (validate-before-destroy):**

1. `assertBackupSize` (≤ 5 MB)
2. `JSON.parse` (syntax)
3. Version check (`1` or `2`)
4. Checksum verify (v2 only)
5. `migrateBackup()` (v1 → v2)
6. `backupFileSchema.safeParse()` (strict Zod)
7. **Only then:** single readwrite transaction → `clear()` all stores → `put()` validated records

**E2E:** `backup.e2e.ts` (round-trip, corrupt import, export timestamp, reset → onboarding).

### 2.6 Mock DELF A2

| Step | Action | Data mutation |
|------|--------|---------------|
| 1 | DELF card on home (any A2 unit completed) | — |
| 2 | `/exam/delf-a2` — 4 skills, 25 sections | — |
| 3 | Objective sections auto-graded; productive self-assessed | — |
| 4 | `scoreExam()` → result | `recordDailyActivity()` only — no progress/SRS writes |

**E2E:** `app.e2e.ts` (full exam run); unit tests for pass/fail/éliminatoire boundaries.

### 2.7 Offline / PWA

| Step | Action |
|------|--------|
| 1 | SW precaches shell + content chunks |
| 2 | `/learn/[unitId]` via SPA `navigateFallback` |
| 3 | Offline banner when `network.online === false` |
| 4 | IndexedDB works without network |

**E2E:** `app.e2e.ts` (manifest, offline shell).

---

## 3. E2E test inventory

All E2E files live in `frenchpath/e2e/`. Shared helpers: `helpers.ts`.

| File | Scenarios | What it verifies |
|------|-----------|------------------|
| `app.e2e.ts` | 9 | Core happy paths: lesson, persistence, SRS, manifest, offline, DELF exam, **CSP on 9 routes** (incl. mock B1/B2/C1), Hindi UI, **replay XP anti-farm** |
| `backup.e2e.ts` | 5 | Export → reset → import round-trip; corrupt JSON preserves data; last-export UI; reset → onboarding |
| `progression.e2e.ts` | 3 | Locked direct URL; unit-2 unlock after unit-1; DELF hidden pre-A2 |
| `checkpoint.e2e.ts` | 2 | Gate banner after units 1–3; passing g1 unlocks unit 4 |
| `settings.e2e.ts` | 4 | Dark theme; daily goal on home; reduce motion class; data-local notice |
| `review.e2e.ts` | 2 | Empty review state; due badge after lesson |
| `accessibility.e2e.ts` | 3 + 5 axe | Keyboard MCQ path; review grade button focus; modal focus trap; **axe WCAG A/AA scans** on onboarding, home, review, progress, settings, lesson (light/en + dark/hinglish) |
| `mobile.e2e.ts` | 2 | `mobile` project only: bottom nav present, every tab ≥44×44; next-lesson hero CTA (`voyage-next`) inside an 844px viewport without scrolling |
| `lesson-shell.e2e.ts` | 2 | Lesson exit control (immediate before any answer, confirm Modal once there is progress); Enter inside a text answer submits |
| `onboarding.e2e.ts` | 1 | Full v2 wizard → home path |
| `gloss.e2e.ts` | 2 | Tap-to-gloss in exercises and bridge markdown |
| `hints.e2e.ts` | 1 | Lesson hint decrements and coach note |
| `tts.e2e.ts` | 1 | TTS voice/speed persist after reload |
| `b1-unlock.e2e.ts` | 1 | B1 band visible after A2 milestone |
| `exam-b1.e2e.ts` | 1 | Mock DELF B1 intro → section flow |
| `celebration.e2e.ts` | 1 | Celebration overlay dismiss |

**Projects.** `playwright.config.ts` defines two projects: `desktop` (Desktop Chrome, every spec) and `mobile` (Pixel 7 emulation, curated `testMatch`: `accessibility.e2e.ts`, `mobile.e2e.ts`). Run one with `npx playwright test --project=mobile`. Widen the mobile `testMatch` once CI time is measured.

**axe policy.** `-core/playwright` with tags `wcag2a`,`wcag2aa`. `critical`/`serious` fail; `moderate`/`minor` are report-only test annotations. Exclude a selector (`.exclude(...)`) for surfaces axe cannot compute (e.g. `color-mix` backgrounds) and comment why; never `disableRules('color-contrast')`.

### 3.1 `data-testid` contract

Settings and critical flows use stable test IDs (add new ones when extending E2E):

| Test ID | Location |
|---------|----------|
| `onboarding-start` (hands off into lesson 1) | `OnboardingWizard.svelte` |
| `unit-card`, `streak-badge`, `daily-goal`, `due-badge`, `delf-card` | Home `+page.svelte` |
| `voyage-hero`, `voyage-next` (next-lesson CTA; **not** a `unit-card` — suites rely on `unit-card.first()` being unit 1) | `VoyageMap.svelte` |
| `lesson-exit`, `lesson-exit-confirm`, `lesson-exit-stay`, `lesson-exit-leave`, `confidence-pulse` (native `<dialog>` Modal) | Lesson `+page.svelte` / `LessonShell.svelte` |
| `locked`, `start-lesson`, `check`, `continue`, `summary`, `xp-awarded`, `practice-note` | Lesson `+page.svelte` |
| `reveal`, `review-done`, `no-reviews`, `grade-buttons` | Review `+page.svelte` |
| `language-select`, `theme-select`, `goal-select`, `retention-select`, `reduce-motion` | Settings |
| `backup-export`, `backup-import`, `backup-file-input`, `import-preview`, `import-confirm` | Settings backup |
| `last-export`, `data-local-notice`, `settings-message` | Settings |
| `reset-progress`, `reset-confirm` | Settings danger zone |
| `offline-banner` | `+layout.svelte` |
| Per exercise type | `mcq-option`, `cloze-input`, `text-answer`, etc. |

### 3.2 E2E helpers (`e2e/helpers.ts`)

- `gotoHome(page, overrides?)` — skip onboarding via IDB for stable flows; `overrides` merges into the seeded settings (e.g. `{ theme: 'dark', uiLanguage: 'hinglish' }`)
- `completeOnboarding(page)` — drive full v2 wizard (tested in `onboarding.e2e.ts`)
- `completeLesson(page)` — drive exercise loop until summary
- `completeCheckpoint(page)` — answer deterministic gate pool and finish checkpoint
- `exportBackupViaSettings(page)` — intercept download, return JSON string
- `importBackupFile(page, json)` — file picker + preview confirm + wait for reload

---

## 4. Unit test inventory

All unit tests use `*.spec.ts` under `src/`. Run subsets by path:

```bash
npm run test:unit -- --run src/lib/pwa
npm run test:unit -- --run src/lib/lesson
```

### 4.1 By domain

| Domain | File(s) | Tests | Covers |
|--------|---------|-------|--------|
| **PWA / backup** | `pwa/backup.spec.ts`, `backupSchema.spec.ts`, `checksum.spec.ts`, `migrations.spec.ts` | 24 | Round-trip, tampered checksum, malformed records, v1 migration, empty/invalid JSON, oversized file, strict schema, concurrent import, preview |
| **Security headers** | `security/headers.spec.ts` | 2 | `vercel.json` + `static/_headers` required headers |
| **Database** | `db/db.spec.ts`, `repositories.spec.ts`, `repositories/reviewLog.spec.ts` | 11 | Settings, SRS index, CRUD, **reviewLog append-only API** |
| **SRS** | `srs/fsrs.spec.ts`, `queue.spec.ts`, `review.spec.ts` | 14 | Scheduling, retention effect, queue cap, due boundary, `recordReview` |
| **Lesson** | `lesson/engine.spec.ts`, `complete.spec.ts`, `progression.spec.ts` | 29 | All 8 exercise types, normalization, XP anti-farm, skill profiles, unlock chain |
| **Gamification** | `gamification/streak.spec.ts`, `activity.spec.ts`, `skillProfileUpdate.spec.ts` | 12 | Streak freezes, daily goal, review+lesson idempotency |
| **Content** | `content/content.spec.ts`, `markdown.spec.ts` | 13 | Zod gate, XSS-safe markdown |
| **Exam** | `exam/score.spec.ts` | 7 | Pass/fail, éliminatoire, boundary scores |
| **Theme** | `theme/apply.spec.ts` | 4 | light/dark/system class application (mocked DOM) |
| **Utils** | `utils/date.spec.ts` | 3 | `todayKey`, `daysBetween` |

### 4.2 Security regression matrix (automated)

| Threat | Unit | E2E | Mitigation |
|--------|------|-----|------------|
| Backup tampering | `backup.spec.ts` | `backup.e2e.ts` | SHA-256 checksum before `clear()` |
| Schema injection | `backupSchema.spec.ts` | corrupt import E2E | Strict Zod + reject unknown keys |
| XSS via content | `markdown.spec.ts` | — | HTML escape before `{@html}` |
| CSP bypass | — | `app.e2e.ts` (6 routes) | Locked `script-src 'self'` |
| DoS via huge import | `backup.spec.ts` | — | `MAX_BACKUP_BYTES` (5 MB) |
| Progress wipe on bad import | `backup.spec.ts` | `backup.e2e.ts` | Validate-before-destroy |
| XP/streak farming | `complete.spec.ts` | replay E2E | `bestCorrect` delta XP |
| HTTP header regression | `headers.spec.ts` | — | CI parses `vercel.json` / `_headers` |
| Review log tampering | `reviewLog.spec.ts` | — | Append-only repository surface |
| Missing HTTP CSP on non-HTML assets, clickjacking | `headers.spec.ts` (per-path, both hosts) | `csp-blob.e2e.ts` | HTTP CSP baseline, `/icon.svg` `default-src 'none'`, `X-Frame-Options: DENY`, `frame-src 'none'`, `form-action 'self'` |
| Sync envelope header tampering, weak passphrase, KDF DoS | `crypto.spec.ts`, `mergeFile.spec.ts` | `sync.e2e.ts` | v2 envelope binds its header as GCM AAD, exact 16/12-byte salt/IV, `.strict()` schema, 600k–1M iterations, passphrase floor in the domain layer |
| Prototype pollution, oversized stores or strings in a file | `safeJson.spec.ts`, `backup.spec.ts`, `backupSchema.spec.ts`, `migrations.spec.ts` | `backup.e2e.ts` | `parseUntrustedJson` strips `__proto__`/`constructor`/`prototype`; per-field and per-store ceilings; migration errors become `DataFileError` |
| Dangerous DOM sinks, `window.opener`, runtime external fetch | `bundleHygiene.spec.ts` | `integrity-and-ux.e2e.ts` | Static scan of `src/` for `innerHTML`, `eval`, `new Function`, un-`rel`'d `_blank`, absolute `fetch()` |
| Tauri / Capacitor privilege creep | `nativeSandbox.spec.ts` | — | Capability list pinned to `core:default`, no global Tauri, no mixed content, cleartext or foreign navigation |
| Compromised model download, unpinned CI actions | `modelDownload.spec.ts`, `actionPins.spec.ts` | — | 120 s timeout, https-only final URL, 60 MB stream cap, SHA-256 pin; every `uses:` pinned to a commit SHA |

---

## 5. Implementation details (regression expansion)

### 5.1 Backup hardening (`src/lib/pwa/backup.ts`)

**Added:**

- `MAX_BACKUP_BYTES = 5 * 1024 * 1024` — checked before `JSON.parse`
- `parseBackupJson()` — empty string and syntax errors with safe messages
- `previewBackup()` — async preview for settings UI (checksum + counts, no DB writes)
- `importInFlight` mutex — rejects concurrent destructive imports
- `importBackupInner()` — separated from public `importBackup()` for clarity

**Schema (`backupSchema.ts`):**

- `backupFileSchema.strict()` — rejects unknown top-level keys
- `dailyGoalXp.min(0)`, `progress.score` clamped 0–100

### 5.2 Settings UX (`src/routes/settings/+page.svelte`)

**Added (Anki-style data safety):**

1. **Data-local notice** — “Your learning data exists only on this device”
2. **Last export timestamp** — stored in `localStorage` key `frenchpath:lastExportAt`
3. **Import preview modal** — shows export date, lesson count, card count before replace
4. **File size pre-check** — rejects files &gt; 5 MB before reading text
5. **`role="alert"`** on `settings-message` for screen readers
6. **`data-testid`** on backup export/import, reset, goal, retention, reduce-motion

**Import flow (step by step):**

1. User picks JSON file → `onFile()`
2. `file.size` checked against `MAX_BACKUP_BYTES`
3. `previewBackup(json)` → show `import-preview` dialog
4. User confirms → `importBackup(json)` → full validate → clear+write → `location.reload()`
5. On error → message shown, **existing data untouched**

### 5.3 New test files

| Path | Purpose |
|------|---------|
| `src/lib/security/headers.spec.ts` | CI gate for security headers |
| `src/lib/theme/apply.spec.ts` | Theme class application |
| `src/lib/db/repositories/reviewLog.spec.ts` | Append-only invariant |
| `e2e/helpers.ts` | Shared Playwright utilities |
| `e2e/backup.e2e.ts` | Backup/reset journeys |
| `e2e/progression.e2e.ts` | Unit lock/unlock |
| `e2e/settings.e2e.ts` | Preferences |
| `e2e/review.e2e.ts` | Review queue UX |
| `e2e/accessibility.e2e.ts` | Keyboard/focus |

### 5.4 Extended specs (edge cases)

- **engine:** empty cloze/dictation, Unicode normalization, partial matching, duplicate reorder words
- **complete:** skill profile threshold (60%), no update below threshold
- **activity:** same-day review after lesson (streak idempotent), goal met via reviews only
- **fsrs:** `targetRetention` affects `scheduled_days` for mature cards
- **queue:** card due exactly at `now` included in queue
- **progression:** cross-CEFR unlock (A1-10 → A2-01)
- **score:** exactly 50/100 pass, skill at 5/25 not eliminated
- **markdown:** script injection escaped, nested emphasis documented
- **backup:** truncated JSON, checksum round-trip, unknown keys, concurrent import

---

## 6. How to add tests

### 6.1 New domain logic

1. Add pure function in `src/lib/<domain>/`
2. Create or extend `*.spec.ts` beside the module
3. Use `resetDatabase()` in `beforeEach` when touching IndexedDB
4. Run: `npm run test:unit -- --run src/lib/<domain>`

### 6.2 New UI journey

1. Add `data-testid` to interactive elements (see §3.1)
2. Add scenario to the appropriate `e2e/*.e2e.ts` or create a new file matching `*.e2e.ts`
3. Reuse `helpers.ts` where possible
4. Run: `npm run test:e2e -- --grep "your test name"`

### 6.3 Backup / data-layer changes

1. Read `offline-data-safety` skill and `docs/superpowers/specs/2026-06-08-data-safety-security-retention-hardening-design.md`
2. Never call `clear()` before full validation
3. Add unit tests proving **bad input leaves existing data intact**
4. Run **pwa-data-reviewer** subagent before merge

### 6.4 Security / header changes

1. Update both `vercel.json` and `static/_headers`
2. Extend `headers.spec.ts` if adding required headers
3. Extend CSP E2E route list in `app.e2e.ts` if adding prerendered routes
4. Run **security-review** subagent before merge

---

## 7. Known gaps & deferred

| Area | Status | Notes |
|------|--------|-------|
| Svelte component unit tests | Deferred | Domain logic tested in Node; UI via E2E |
| RecordCompare / microphone | Manual QA | Permissions-Policy tested; E2E mic flaky in CI |
| Progress page metrics E2E | Partial | CSP visit only |
| Service worker update UX | Covered | `e2e/update-prompt.e2e.ts` + `src/lib/pwa/updatePrompt.spec.ts` |
| Visual regression | Manual + browser audit | Light/dark desktop + mobile verification |
| v1 backup preview counts | Low risk | Preview shows 0 for legacy flat layout; import still migrates |
| Invalid SRS ISO dates | Hardened | `z.iso.datetime()`, calendar `YYYY-MM-DD`, FSRS memory-state refine, and `MAX_EPOCH_MS` bounds enforced in `backupSchema.ts` |

---

## 9. v2+ UX additions

| Area | Coverage |
|------|----------|
| Checkpoint gates | `gates.spec.ts`, `progression.spec.ts`, `e2e/checkpoint.e2e.ts` |
| Difficulty tiers | `tiers.spec.ts`, `checkpoint.spec.ts`, settings `difficulty-tier-select` |
| Celebrations | `orchestrator.spec.ts`, `e2e/celebration.e2e.ts`, `CelebrationOverlay` (`<Modal>`) testids |
| Onboarding wizard | `e2e/onboarding.e2e.ts`, 3-step flow in `helpers.completeOnboarding()` |
| Share cards | `shareCard.spec.ts`, progress `share-progress` button |
| Glosses on packs | `content.spec.ts` enforces `glosses{}` on all cards |
| Locales | Paraglide `bn`, `ta`, `te`, `kn`, `mr`, `gu`, `pa`, `ml`, `or`, `as` message files; `localeCoverage.spec.ts`; `e2e/i18n-locales.e2e.ts` (13-language phone walk), `e2e/i18n-first-visit.e2e.ts` |

**New E2E files:** `onboarding.e2e.ts`, `checkpoint.e2e.ts`, `celebration.e2e.ts`

**New test IDs:** `checkpoint-node-{gateId}`, `checkpoint-start`, `celebration-overlay`, `celebration-skip`, `difficulty-tier-select`, `assessment-history`, `share-progress`

---

## 10. 18-Point integrity, security & UX regression coverage (Dec 2026)

Authoritative counts live in [SPEC.md §5](./spec/SPEC.md#5-architecture-overview).

| Category | Coverage |
|---|---|
| 1–2. IndexedDB CRUD & Persistence | `src/lib/db/db.spec.ts`, `src/lib/db/repositories.spec.ts` (all 8 stores, index bounds, 24h cooldowns), `src/lib/pwa/wipeLocalData.spec.ts`, `e2e/backup.e2e.ts`, `e2e/integrity-and-ux.e2e.ts` |
| 3. Validation & Duplicate Keys | `src/lib/pwa/backupSchema.spec.ts` (non-negative bounds, `YYYY-MM-DD`, `grade` 1–4, duplicate primary-key rejection), `src/lib/content/content.spec.ts`, `src/lib/content/referentialIntegrity.spec.ts` |
| 4–5. Endpoint Reliability & Error Handling | `src/lib/platform/updates.spec.ts`, `src/lib/speech/modelSource.spec.ts` (HTTP 404/500), `e2e/integrity-and-ux.e2e.ts` (`/version.json` 500 + pinned releases URL, mic-denied alert `record-mic-error`, non-sync file rejection) |
| 6–7. Concurrency & Referential Integrity | `src/lib/content/referentialIntegrity.spec.ts` (concurrent `completeLesson` / `awardAssessmentXp` single-award serialization, gate→manifest & exam schema cross-checks), `src/lib/speech/modelSource.spec.ts` (concurrent download dedup), `src/lib/sync/mergeFile.spec.ts`, `src/lib/pwa/backup.spec.ts` |
| 8–10. E2EE Auth, Direct-URL Gates & Session Cooldowns | `src/lib/sync/crypto.spec.ts`, `e2e/sync.e2e.ts` (`>=8`-char wrong passphrase AES-GCM rejection + idempotent re-import), `src/lib/lesson/gates.spec.ts` (`gateLockReason`, `isExamSlugUnlocked`), `e2e/integrity-and-ux.e2e.ts` (direct-URL lock checks on `/learn/*`, `/checkpoint/*`, `/exam/*`, 24h cooldown reload survival) |
| 11–14. Input Security, CSP, Secret Hygiene & DoS Bounds | `src/lib/security/headers.spec.ts`, `src/lib/security/bundleHygiene.spec.ts` (zero runtime `@anthropic-ai/sdk`, zero hardcoded secrets, `VITE_E2E` scoped to `asr.ts`, zero raw `{@html}` sinks), `src/lib/speech/modelSource.spec.ts` (`MAX_MODEL_BYTES` stream cap), `e2e/integrity-and-ux.e2e.ts` (zero external-origin requests) |
| 15–18. Capabilities, Notifications, Sync & File Handling | `src/lib/audio/tts.spec.ts`, `src/lib/pwa/revisionNotify.spec.ts`, `src/lib/pwa/merge.spec.ts`, `e2e/sync.e2e.ts`, `e2e/backup.e2e.ts`, `e2e/integrity-and-ux.e2e.ts` |
| UX & Retention Loop | `src/lib/path/legGroups.spec.ts`, `src/lib/utils/accentInsert.spec.ts`, `src/lib/srs/practiceQueue.spec.ts`, `src/lib/gamification/stamps.spec.ts`, `e2e/integrity-and-ux.e2e.ts` |
| Responsive & Orientation Matrix | `src/lib/platform/viewportGeometry.spec.ts`, `e2e/responsive-orientation.e2e.ts` (8 device viewports `320×568` → `2560×1440`, live portrait↔landscape rotation for nav/SVG/`GlossPopover`, `667×375` landscape modal reachability, onboarding narrow/landscape check, PWA manifest `orientation` check) |

**Added test IDs:** `voyage-city-{level}`, `voyage-city-v-{level}`, `voyage-leg-group`, `voyage-return-active`, `voyage-city-locked-note`, `freeze-info-banner`, `beta-info-trigger`, `beta-info-banner`, `french-accent-bar`, `accent-key`, `accent-shift`, `confidence-skip`, `review-load-retry`, `review-practice-tricky`, `review-practice-banner`, `passport-stamps`, `passport-stamp`, `record-mic-error`

### 10.1 Two-tier Playwright matrix (`e2e/matrix/`)

Tier-1 (`npm run test:e2e`, `ci.yml`) runs the 39 fast regression specs (`189` runs) and ignores `**/matrix/**` unless `E2E_FULL=1`. Tier-2 (`npm run test:e2e:matrix`, `scripts/run-e2e.mjs`, `.github/workflows/e2e-full.yml`) adds 5 exhaustive boundary/fault-injection specs (`35` runs: `30` desktop + `5` Pixel 7 mobile) wrapped by the auto-attached `strictGuard` fixture (`e2e/matrix/fixtures.ts`), which fails on any uncaught `pageerror`, unexpected `console.error`, DOM `securitypolicyviolation`, console secret/stack leak, or non-localhost network request.

| Suite | Tests | Coverage |
|---|---|---|
| `db-lifecycle-and-concurrency.matrix.e2e.ts` | `DB-1`–`DB-6` | Live Chromium IDB `v1 -> v2` migration + 5 secondary indexes; `QuotaExceededError`/`SecurityError`/generic `unhandledrejection` banners; two-tab `blocked -> ready` handshake; cross-tab `storage` theme sync; two-tab concurrent lesson commit serialization; orphaned `srsCards` tolerance |
| `network-and-sw-faults.matrix.e2e.ts` | `NET-1`–`NET-6` | Deferred B2 chunk failure + `lesson-load-retry`; `/deferred-lessons.json` HTTP 500 silence + SW offline serving of warmed B2 chunk; `SpeakExercise` HTTP 500 & `> 60 MB` stream-cap fallback; `/version.json` non-SemVer/prerelease/pinned-URL matrix; missing `/workbox-*` & chunk 404 zero cache poisoning; mid-lesson offline drop & reconnect |
| `exercises-and-scoring.matrix.e2e.ts` | `EX-1`–`EX-7` | `ReorderExercise` partial gate/undo/canonical reveal; `MatchingExercise` partial gate, `GenderExercise` `1`/`2` keys, `ProductiveExercise` `minChecks` + model reveal; `ReadingExercise` multi-question draft revision + typographic folding (`’`, accents, whitespace); `< 60%` vs `100%` `skillProfile` & delta-XP boundary; Checkpoint Easy vs Hard hints; DELF A2 `< 5/25` eliminatory failure -> passing retake -> `100/100` zero duplicate XP; 2-day freeze vs 3-day break + real 500-review FSRS WASM Worker tuning & reset |
| `security-and-import-fuzz.matrix.e2e.ts` | `SEC-1`–`SEC-6` | Synthetic `51 MiB` `.json` & `76 MiB` `.fpsync` pre-parse size caps; prototype-key stripping + checksum-valid hostile JSON fuzzing (`.strict()`, duplicate PK, `9e15` epoch, `schemaVersion: 99`); `.fpsync` passphrase floor, console secret hygiene, and v2 AAD/iterations/downgrade/v99 tamper rejection; pre-reload `localStorage` boot-mirror realignment on dark-Hindi restore; active XSS probes; CSP verification across all 10 route families + `/200.html` + live inline-script block |
| `navigation-and-mobile-ux.matrix.e2e.ts` | `NAV-1`–`NAV-5` (desktop + mobile) | `/learn` redirect + unknown checkpoint/exam handling; Back/Forward history sync; `ExitGuard` Escape/Stay/Leave + `body.fp-exam-mode` cleanup; light + dark WCAG 2.1 A/AA axe scans on `/placement`, `/lexicon`, `/checkpoint/g1`, `/exam/delf-a2`, `/privacy`; zero horizontal overflow + `>= 44px` interactive touch targets |

**Matrix test IDs:** `db-quota-dismiss`, `unexpected-error-banner`, `unexpected-error-dismiss`, `checkpoint-hint`, `checkpoint-load-retry`, `reorder-placed`, `productive-rubric-check`, `productive-model-details`

See [Data sovereignty](./data-sovereignty.md) for learner data model.

---

## 11. Security operations

### Local secret scan and dependency intake

```bash
npm run security:scan   # gitleaks on staged changes; needs the gitleaks binary on PATH
npm run security:pins   # fails if any workflow action is not pinned to a commit SHA
```

The weekly `.github/workflows/security-audit.yml` run adds a full-history gitleaks scan, `npm audit`, a RustSec `cargo audit` of the committed `src-tauri/Cargo.lock`, and the action-pin check. It is read-only: it reports in the run summary and never commits.

PRs that touch `package.json` or `Cargo.toml` must tick the five-point dependency-intake list in `.github/PULL_REQUEST_TEMPLATE.md` (exact name, install scripts, maintainer and age, stdlib necessity, committed lockfile).

### Page Integrity and emergency header changes

Vercel Page Integrity (script monitoring on Pro and Enterprise plans) is intentionally **not** enabled. FrenchPath ships no third-party scripts, analytics, tag managers or payment flows, and its CSP is `'self'`-only, so there is nothing for it to watch.

If a browser engine change ever makes a CSP directive misfire in production, change the header without waiting for a full redeploy:

1. Stage the change with `vercel routes` as a `Content-Security-Policy-Report-Only` header first.
2. Diff the staged version against production, and load `/`, `/review`, `/progress`, `/settings`, `/learn/a1-unit-01` and `/exam/delf-a2` with the console open.
3. Publish only when there are no violations, then mirror the change into `vercel.json`, `static/_headers`, `svelte.config.js` and `tauri.conf.json` so the next deploy matches.

The HTTP CSP deliberately omits `default-src` and `script-src` on HTML routes. SvelteKit writes a per-page `<meta>` CSP with script hashes, and two policies intersect, so a second `script-src` at the HTTP layer would block hydration.

---

## 8. Related docs

- [Launch checklist](./launch-checklist.md) — pre-production manual + automated gates
- [Content curation](./content-curation.md) — A1/A2 launch gate vs B1–C1 template curation
- [Data safety spec](./superpowers/specs/2026-06-08-data-safety-security-retention-hardening-design.md)
- [AGENTS.md](../AGENTS.md) — agent routing and skill map
- [frenchpath/README.md](../frenchpath/README.md) — product overview and scripts
