# Verified Empirical Facts Ledger (`facts.md`)

Generated during the multi-lens review (`/adversarial-review`, `/security-and-hardening`, `/code-quality`, `/react-best-practices`, `/impeccable`) of uncommitted Wave 0 (`feat/v1-1-wave-0-foundation`, branched from `d11a993`) and Waves 0–5 of `plans/2026-12-21-v1-1-learner-experience-program-plan.md`.

## 1. Build, Typecheck, Lint, Dist Budget, Security Pins & E2E Matrix

| Claim | Status | Verification Command & Output |
|---|---|---|
| SvelteKit / TypeScript strict check passes on Wave 0 | `VERIFIED` | `npm run check` -> `svelte-check found 0 errors and 0 warnings` |
| Prettier + ESLint pass on Wave 0 | `VERIFIED` | `npm run lint` -> exit `0` (`0` errors, `0` warnings) |
| Production build & precache budget (`verify:dist`) pass | `VERIFIED` | `npm run vercel-build` -> `189` precache entries, `3787.1 KiB / 4394.5 KiB` cap |
| GitHub Actions workflow pins pass | `VERIFIED` | `npm run security:pins` -> `All action references in 4 workflow file(s) are SHA-pinned.` |
| Existing `SPEC.md` anchor validation passes, but Wave 0 stores/routes are not yet recorded in `SPEC.md` | `VERIFIED` | `npm run spec:validate` -> `185` anchors OK; `docs/spec/SPEC.md` still documents `DB_VERSION = 2` (8 stores) and 4 primary nav tabs |
| Full Playwright E2E + Tier-2 boundary matrix passes against `DB_VERSION = 3` | `VERIFIED` | `$env:PORT='4174'; $env:E2E_FULL='1'; npx playwright test` -> `100 passed, 15 skipped (mobile-project gated), 0 failed` |
| `npm audit` live advisory network lookup inside sandbox | `UNVERIFIED` | Sandbox blocks external registry network access (`BypassSandbox: false`); dependency lockfile was unchanged in Wave 0 (`git diff package-lock.json` empty). |

## 2. CRDT Merge & Backup Boundary Empirical Probe (`verify-review-facts.ts`)

Executed via `npx tsx scratch/verify-review-facts.ts` importing `mergePayloads` from `frenchpath/src/lib/pwa/merge.ts`:

1. **`mergeMistake` non-commutativity on activity-timestamp ties (`VERIFIED`):**
   - `frenchpath/src/lib/pwa/merge.ts:339-342` sets `const winner = rAct > lAct ? remote : local;`.
   - When `mistakeActivityAt(A) === mistakeActivityAt(B)` (`1_700_000_500_000`, e.g. Device A missed at `t=500s` while Device B resolved at `t=500s`, or clock collision), `mergePayloads(A, B)` yields `lastWrongAnswer: 'Device-A-Wrong'`, `rubricRuleIds: ['rule-a', 'rule-b']`, whereas `mergePayloads(B, A)` yields `lastWrongAnswer: 'Device-B-Wrong'`, `rubricRuleIds: ['rule-b', 'rule-a']` (`commutative: false`).
2. **`mergeMistake` `rubricRuleIds` non-associativity across 3 devices (`VERIFIED`):**
   - `frenchpath/src/lib/pwa/merge.ts:350-353` computes `[...new Set([...winner.rubricRuleIds, ...other.rubricRuleIds])].slice(0, 20)` without sorting before slicing.
   - With `m1` (`t=2000`, `['rule-1']`), `m2` (`t=3000`, `['rule-2']`), `m3` (`t=1000`, `['rule-3']`), `merge(merge(m1, m2), m3)` yields `['rule-2', 'rule-1', 'rule-3']` while `merge(m1, merge(m2, m3))` yields `['rule-2', 'rule-3', 'rule-1']` (`associative: false`). When `>20` unique rules accumulate across 3 devices, `.slice(0, 20)` retains different rules depending on sync order.
3. **`mergePracticeProgress` non-commutativity on `updatedAt` ties (`VERIFIED`):**
   - `frenchpath/src/lib/pwa/merge.ts:373` sets `const winner = remote.updatedAt > local.updatedAt ? remote : local;`.
   - When `updatedAt` ties with divergent metadata (`cefrLevel: 'A1'` vs `'A2'`), `mergePayloads(A, B)` yields `'A1'` and `mergePayloads(B, A)` yields `'A2'` (`commutative: false`).
4. **`MergeSummary` silently reports zero changes for practice-only / mistake-only `.fpsync` files (`VERIFIED`):**
   - `frenchpath/src/lib/pwa/merge.ts:158-181, 201` merges new `mistakes` and `practiceProgress` rows without incrementing any counter in `MergeSummary` (`{ newReviews, newProgress, newCards, newAssessments, replaced }`). `previewSyncMerge` (`src/lib/sync/mergeFile.ts:103-110`) therefore returns all zeroes when a sync file contains only newly added verb drills, dialogues, or mistakes.
5. **Worst-case new-store payload size vs `MAX_BACKUP_BYTES` (`VERIFIED`):**
   - At `MAX_ROWS.mistakes = 2,000` (`backupSchema.ts:30`) and `MAX_ROWS.practiceProgress = 5,000` (`backupSchema.ts:31`) filled to maximum string and array ceilings, serialized JSON adds `8.70 MiB + 2.00 MiB = 10.70 MiB`, well within `MAX_BACKUP_BYTES = 50 MiB` (`backup.ts:33`) and `MAX_SYNC_BYTES = 75 MiB` (`mergeFile.ts:24`).

## 3. CSP, Headers, WASM Threading & Frontend Architecture Facts

1. **Duplicate HTTP CSP `worker-src 'self' blob:` omitted from Wave 5 plan (`VERIFIED`):**
   - `plans/2026-12-21-v1-1-learner-experience-program-plan.md:217` (Step 5.3) lists only `frenchpath/svelte.config.js` and `frenchpath/src-tauri/tauri.conf.json` for tightening `worker-src 'self'`.
   - Both `frenchpath/vercel.json:31` and `frenchpath/static/_headers:9` explicitly declare `worker-src 'self' blob:` in HTTP `Content-Security-Policy`.
2. **No `Cross-Origin-Embedder-Policy: require-corp` (`SharedArrayBuffer` disabled) (`VERIFIED`):**
   - `frenchpath/vercel.json:22-23` and `frenchpath/static/_headers:5-6` set `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Resource-Policy: same-origin`, without `Cross-Origin-Embedder-Policy: require-corp`. `SharedArrayBuffer` is therefore unavailable in production browsers; `onnxruntime-web` WASM must force `ort.env.wasm.numThreads = 1` and `ort.env.wasm.proxy = false` inside `asr.worker.ts` so it never spawns a nested `blob:` proxy worker or requires `SharedArrayBuffer`.
3. **Full-store `.getAll()` deserialization & `$lib/db` barrel import on `/practice` (`VERIFIED`):**
   - `frenchpath/src/routes/practice/+page.svelte:4` imports from barrel `$lib/db` (`src/lib/db/index.ts`, re-exporting all 10 repositories).
   - `frenchpath/src/routes/practice/+page.svelte:73-88` embeds `readAtomically` inline (unlike `src/lib/path/homeSnapshot.ts` and `src/lib/gamification/progressSnapshot.ts`) and calls `tx.objectStore('mistakes').getAll()` and `tx.objectStore('practiceProgress').getAll()` on every mount, while `src/lib/db/repositories/mistakes.ts:23-30` (`countActiveMistakes`) also calls `getAllMistakes()`.
4. **Unused Wave 0 chrome state & missing CSP E2E route coverage (`VERIFIED`):**
   - `shellChrome.holdUpdateForActiveDrill` (`src/lib/shell/chrome.svelte.ts:6`, `src/routes/+layout.svelte:126`) has zero writers and zero unit/E2E tests in Wave 0.
   - `frenchpath/e2e/app.e2e.ts:170-181` (`no CSP violations on core and dynamic routes`) omits `/practice` and `/lexicon`.
5. **Design contract & hardcoded syllabus word count drift (`VERIFIED`):**
   - `DESIGN.md:44` specifies `4 >=44px tabs` in `nav.fp-mobile-nav`; `+layout.svelte:64-70` renders `5` tabs.
   - `frenchpath/src/routes/practice/+page.svelte:11` hardcodes `const TOTAL_SYLLABUS_WORDS = 748;` instead of deriving from `manifest.json`.
