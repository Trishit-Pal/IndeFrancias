# Seats 1 & 2 — Adversarial Plan, Security, Code Quality & Frontend Performance Review

**Provenance (`[DEGRADED — single-context]`):** Subagents `7d7e4415-4527-4a0d-9ef2-97af4017eb3c` (Seat 1: Adversarial & Security) and `5294607e-b85b-4a9b-8d96-6367d0da10b7` (Seat 2: Code Quality & Performance) hit `RESOURCE_EXHAUSTED (code 429)` on invocation. Per model-switching guardrails, models were not silently swapped; Seats 1 & 2 were executed via direct empirical verification in the main context (`facts.md`). Seat 3 (`5f6e28a8-9eec-453e-b7b8-99630db88a22`, Impeccable UX) completed in an isolated fresh context (`review-impeccable-ux.md`).

---

## Part 1 — Adversarial Plan & Security Review (`adversarial-review` + `security-and-hardening`)

### Finding S1 (High — Plan / Security Defect, Wave 5): Incomplete CSP Tightening & `onnxruntime-web` Nested `blob:` Worker Trap
- **Evidence:** `plans/2026-12-21-v1-1-learner-experience-program-plan.md:217` (Step 5.3) updates `worker-src 'self'` only in `frenchpath/svelte.config.js` and `frenchpath/src-tauri/tauri.conf.json`, omitting `frenchpath/vercel.json:31` and `frenchpath/static/_headers:9`, both of which serve `worker-src 'self' blob:` in HTTP `Content-Security-Policy`. Furthermore, `vercel.json:22-23` sets `COOP: same-origin` and `CORP: same-origin` without `Cross-Origin-Embedder-Policy: require-corp` (`SharedArrayBuffer` unavailable).
- **Failure Timeline:**
  1. Wave 5 removes `blob:` from `svelte.config.js` and `vercel.json`, and ships self-hosted `onnxruntime-web` inside `asr.worker.ts`.
  2. Unless `ort.env.wasm.proxy = false` and `ort.env.wasm.numThreads = 1` are set before session creation, `onnxruntime-web` attempts either `SharedArrayBuffer` thread pool initialization (failing without `COEP: require-corp`) or spawns an internal proxy Web Worker from a synthesized `Blob` URL—immediately blocked by `worker-src 'self'`, breaking all `/learn` and `/practice/dialogues` speaking exercises in production while unit tests (mocked worker) pass.
- **Fix:** Update `svelte.config.js`, `src-tauri/tauri.conf.json`, `vercel.json:31`, and `static/_headers:9` in lockstep; explicitly configure `ort.env.wasm.numThreads = 1`, `ort.env.wasm.proxy = false`, and explicit local `.wasm` paths (`/models/ort/`) inside `asr.worker.ts`; and add a live Chromium Playwright speaking/worker boot assertion against `npm run preview` with strict CSP headers enforced.

### Finding S2 (Medium — Wave 0 Implementation Defect): CRDT Non-Commutativity, Non-Associativity & Silent Zero-Count Sync Preview in `merge.ts`
- **Evidence:** Empirically proven by `scratch/verify-review-facts.ts` against `frenchpath/src/lib/pwa/merge.ts:158-181, 201, 338-389`:
  1. `mergeMistake` (`line 341`) and `mergePracticeProgress` (`line 373`) break ties via `>` (`local` wins on equality), violating commutativity (`merge(A, B) !== merge(B, A)`).
  2. `mergeMistake` (`lines 350-353`) concatenates `[...winner.rubricRuleIds, ...other.rubricRuleIds]` without canonical sorting before `.slice(0, 20)`, violating associativity (`merge(merge(m1, m2), m3) !== merge(m1, merge(m2, m3))`) even with 3 total rules.
  3. `MergeSummary` (`lines 33-40, 158-181, 201`) omits new `mistakes` and `practiceProgress` rows (`!l`), so `previewSyncMerge` (`src/lib/sync/mergeFile.ts:103-110`) reports `0` new records when syncing verb/dialogue/mistake sessions across devices.
- **Fix:** Add deterministic canonical tie-breaking when timestamps are equal; sort deduplicated `rubricRuleIds` lexicographically before `.slice(0, MAX_MERGED_RUBRIC_RULES)`; track new/updated `mistakes` and `practiceProgress` in `MergeSummary` (or roll into `newProgress` / dedicated fields with UI support); and add 2-way commutativity + 3-way associativity property tests in `merge.spec.ts`.

### Finding S3 (Medium — Wave 1–4 Operational & Storage Hazard): Native APK/EXE Asset Bloat & Cache Storage `QuotaExceededError`
- **Evidence:** `plans/2026-12-21-v1-1-learner-experience-program-plan.md:62-99` (Wave 1) unpacks ~2,200 `.mp3` clips (~30–45 MB) into `frenchpath/static/audio/` during build while excluding `audio/**` only from Workbox `globIgnores`.
- **Failure Timeline:**
  1. Capacitor (`npm run build:cap`) and Tauri (`npm run build:desktop`) package everything emitted into `frenchpath/build/` (copied directly from `static/`), inflating the Android `.apk` and Windows `.exe` from ~65 MB to ~105–115 MB even though audio packs are supposed to be opt-in per-CEFR downloads.
  2. On low-end Android WebViews (32 GB storage, tight browser quota), downloading B1–C1 audio into Cache Storage (`fp-audio-packs`) can throw `DOMException: QuotaExceededError` mid-batch, leaving half-populated audio packs or starving IndexedDB writes.
- **Fix:** Keep `static/audio/` unpacked only for hosted web CDN serving (or strip `build/audio` in `build:cap`/`build:desktop` unless A1–A2 bundling is explicitly chosen), guard `fp-audio-packs` batch writes with `navigator.storage.estimate()` preflight + `isStorageQuotaError` transactional rollback of partial level downloads, and test quota failure recovery.

### Finding S4 (Low — Cutover / Mixed-Version Fleet Hazard): `v1.0.0` (Backup v3) <-> `v1.1` (Backup v4) `.fpsync` Asymmetry
- **Evidence:** `frenchpath/src/lib/pwa/backupSchema.ts:249` bumps `CURRENT_BACKUP_VERSION = 4`.
- **Behavior:** `v1.1` imports `v1.0.0` v3 backups/sync files seamlessly via `migrations.ts` (`3 -> 4`). Conversely, an un-updated offline `v1.0.0` device importing a `v1.1` v4 file cleanly rejects it with `backup_newer_version` (non-destructive). Document this explicitly in Settings Sync / release notes so two-device offline users update both devices to `v1.1`.

---

## Part 2 — Code Quality (`code-quality` Axis A) & Frontend Performance (`react-best-practices`)

- **Required (`code-quality` Hard Rules 1 & 3 + `react-best-practices` IDB / `async-parallel`):** `frenchpath/src/routes/practice/+page.svelte:69-95` inlines a raw 3-store `readAtomically` transaction directly inside the route component and calls `.getAll()` on `mistakes` (up to `2,000` rows) and `practiceProgress` (up to `5,000` rows), deserializing up to 7,000 full objects (~10.7 MiB worst-case) across the IndexedDB structured-clone bridge on every `/practice` tab tap just to count integers—while `src/lib/db/repositories/mistakes.ts:23-30` (`countActiveMistakes`) duplicates the same `.getAll()` anti-pattern. Sibling routes isolate single-transaction snapshots in pure Node-tested modules (`src/lib/path/homeSnapshot.ts`, `src/lib/gamification/progressSnapshot.ts`). Extract `src/lib/practice/practiceSnapshot.ts` (+ `practiceSnapshot.spec.ts`), avoid querying unshipped stores in Wave 0, and use index key cursors (`openKeyCursor`) or `count()` rather than `.getAll()`.
- **Required (`react-best-practices` `bundle-barrel-imports`):** `frenchpath/src/routes/practice/+page.svelte:4` (`import { readAtomically } from '$lib/db'`) and `frenchpath/src/routes/lexicon/+page.svelte:4` import through the `$lib/db/index.ts` barrel, pulling all 10 repository modules into route chunks. Import directly from `$lib/db/db` and `$lib/db/repositories/*`.
- **Required (`code-quality` Speculative / Untested Code):** `shellChrome.holdUpdateForActiveDrill` (`src/lib/shell/chrome.svelte.ts:6`, `src/routes/+layout.svelte:126`) has zero writers and zero unit/E2E tests in Wave 0. Either wire and test it against an active Wave 0 drill or defer the state flag until Wave 2 introduces verb drills.
- **Required (`code-quality` Security Regression Coverage):** `frenchpath/e2e/app.e2e.ts:170-181` checks CSP console violations across core routes but omits `/practice` and `/lexicon`. Add both routes.
- **Optional (`react-best-practices` `rerender-derived-state`):** `frenchpath/src/routes/practice/+page.svelte:39-67, 207` evaluates `studio.countLabel()` closure thunks inside `{#each}` template render instead of deriving a view-model array via `$derived`.
- **Nit (`code-quality` Magic Constant):** `frenchpath/src/routes/practice/+page.svelte:11` hardcodes `TOTAL_SYLLABUS_WORDS = 748`; derive from `manifest.json` unit `cardCount` summaries so content edits cannot drift.

---

## Part 3 — Spec Pass (`code-quality` Axis B — Kept Separate from Axis A)

1. **`docs/spec/SPEC.md` §3 Invariant 7 & §10 DoD ("Spec is living"):** Wave 0 modifies `DB_VERSION` (`2 -> 3`, 8 -> 10 object stores), `CURRENT_BACKUP_VERSION` (`3 -> 4`), deferred precache globbing, and primary navigation routes, yet `docs/spec/SPEC.md` (§4 Capability Map, §5 Architecture & Store/Test Counts, §11 Revision Log) and `memory.md` have not yet been updated in the working tree.
2. **`DESIGN.md:44` vs `+layout.svelte:64-70`:** `DESIGN.md:44` specifies *"Opaque docked bottom tab bar (`nav.fp-mobile-nav`) with 4 >=44px tabs"*, whereas Wave 0 renders 5 tabs without updating `DESIGN.md` or adapting short-landscape / `320px` Indic typography.
3. **`SPEC.md` §3 High-Severity Gate on Wave 5 (`plans/2026-12-21-v1-1-learner-experience-program-plan.md:216-226`):** Wave 5 replaces `'unsafe-eval'` with `'wasm-unsafe-eval'` and removes `worker-src blob:`. Per `SPEC.md` §3, any edit to §3 Constitutional Non-Negotiables or §7 ADRs requires explicit human approval before editing `SPEC.md`.
