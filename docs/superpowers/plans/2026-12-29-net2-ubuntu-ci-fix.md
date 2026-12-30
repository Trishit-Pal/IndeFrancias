# Ubuntu CI NET-2 Offline B2 Lesson Fix — Implementation Plan

Design spec: `docs/superpowers/specs/2026-12-29-net2-ubuntu-ci-fix-design.md`
Branch: `fix/net2-ubuntu-sw-offline` (worktree `.worktrees/fix-net2-ubuntu-sw-offline`, base `main` `18e7f2d`)

## Phases

### Phase 1: Worktree Bootstrap & Ubuntu CI Diagnostic Probe
Verified when: `gh workflow run e2e-full.yml --ref fix/net2-ubuntu-sw-offline` completes on Ubuntu 24.04 (`Chromium 161.0.8219.4`) and yields `net2-diagnostics.json` (plus stderr summary and `net2-trace.zip` if failed), unambiguously identifying which of Outcomes A–D caused `loadLesson('b2-unit-04')` to enter `phase = 'error'`.
Files to touch: `frenchpath/src/routes/learn/[unitId]/+page.svelte` (temporary probe only), `frenchpath/e2e/matrix/network-and-sw-faults.matrix.e2e.ts` (temporary probe).

#### Step 1.1: Install clean dependencies in fix worktree (Size: XS)
- Acceptance criteria:
  - `node_modules` and Paraglide messages compile cleanly against `main`'s `package-lock.json`.
  - Baseline unit checks (`bundleHygiene.spec.ts` and `warmLessons.spec.ts`) pass before any edits.
- Verification command: `cd frenchpath && npm ci && npx vitest run src/lib/security/bundleHygiene.spec.ts src/lib/pwa/warmLessons.spec.ts`
- Files likely touched: none (gitignored `frenchpath/node_modules`, `frenchpath/src/lib/paraglide`)
- Test seams: `src/lib/security/bundleHygiene.spec.ts`, `src/lib/pwa/warmLessons.spec.ts`
- Blocked by: none

#### Step 1.2: Author temporary Phase A diagnostic probe (Size: S)
- Acceptance criteria:
  - `loadLesson()`'s `catch (err)` in `frenchpath/src/routes/learn/[unitId]/+page.svelte` temporarily records serialized error text on `window.__fpLastLessonLoadError` without referencing `VITE_E2E` or emitting `console.error` (preserving `bundleHygiene.spec.ts` and `NET-1` `strictGuard`).
  - `NET-2` writes `net2-diagnostics.json` and `net2-trace.zip` directly to `testInfo.outputPath(...)` on failure and logs a compact JSON diagnostic summary to `console.error` in the Node runner.
  - Typecheck, bundle-hygiene unit spec, and local `network-and-sw-faults.matrix.e2e.ts` pass.
- Verification command: `cd frenchpath && npm run check && npx vitest run src/lib/security/bundleHygiene.spec.ts && npm run vercel-build` (plus local Playwright run of `e2e/matrix/network-and-sw-faults.matrix.e2e.ts`)
- Files likely touched: `frenchpath/src/routes/learn/[unitId]/+page.svelte`, `frenchpath/e2e/matrix/network-and-sw-faults.matrix.e2e.ts`
- Test seams: `src/lib/security/bundleHygiene.spec.ts`, `e2e/matrix/network-and-sw-faults.matrix.e2e.ts` (`NET-1`, `NET-2`)
- Blocked by: Step 1.1

#### Step 1.3: Capture exact Ubuntu CI failure via `workflow_dispatch` (Size: XS)
- Acceptance criteria:
  - Temporary probe commit is pushed to `origin/fix/net2-ubuntu-sw-offline` and `e2e-full.yml` is triggered via `gh workflow run e2e-full.yml --ref fix/net2-ubuntu-sw-offline`.
  - Failure output (`gh run view <id> --log-failed` and downloaded `e2e-full-playwright-artifacts`) identifies the exact failing chunk URL, cache diff, SW controller state, and/or `window.__fpLastLessonLoadError`.
- Verification command: `gh workflow run e2e-full.yml --ref fix/net2-ubuntu-sw-offline` followed by `gh run watch <id>` and `gh run download <id> -n e2e-full-playwright-artifacts`
- Files likely touched: none (CI artifact capture into scratch directory)
- Test seams: GitHub Actions `.github/workflows/e2e-full.yml` (`ubuntu-24.04`)
- Blocked by: Step 1.2

### Phase 2: Root-Cause Fix & Probe Cleanup
Verified when: Temporary probe commit is dropped from branch history, only the proven fix from the design spec's decision matrix is committed with unit/static regression coverage, and all local build, static, unit, and `network-and-sw-faults.matrix.e2e.ts` checks pass.
Files to touch: Determined strictly by Phase 1 diagnosis (`frenchpath/src/lib/pwa/warmLessons.ts` + `warmLessons.spec.ts` for Outcome A; `frenchpath/vite.config.ts` + `scripts/verify-dist.mjs` for Outcome B; `frenchpath/e2e/matrix/network-and-sw-faults.matrix.e2e.ts` for Outcome C; targeted runtime module + spec for Outcome D).

#### Step 2.1: Drop temporary probe commit and implement proven fix (Size: S)
- Acceptance criteria:
  - Branch resets cleanly to the pre-probe plan commit so zero temporary `window.__fpLastLessonLoadError` instrumentation remains in `learn/[unitId]/+page.svelte`.
  - Only the proven root-cause fix(es) from `docs/superpowers/specs/2026-12-29-net2-ubuntu-ci-fix-design.md` §2 Phase B are implemented along with matching unit/build regression test(s).
  - No `NET-2` offline assertions or timeouts are weakened.
- Verification command: `cd frenchpath && npx vitest run`
- Files likely touched: subset of `frenchpath/src/lib/pwa/warmLessons.ts`, `frenchpath/src/lib/pwa/warmLessons.spec.ts`, `frenchpath/vite.config.ts`, `frenchpath/scripts/verify-dist.mjs`, `frenchpath/e2e/matrix/network-and-sw-faults.matrix.e2e.ts`
- Test seams: `src/lib/pwa/warmLessons.spec.ts`, `scripts/verify-dist.mjs`, `e2e/matrix/network-and-sw-faults.matrix.e2e.ts`
- Blocked by: Step 1.3

#### Step 2.2: Run full local verification gates in fix worktree (Size: S)
- Acceptance criteria:
  - `check`, `lint`, `spec:validate`, `test:unit`, and `vercel-build` (`verify:dist`) all exit `0`.
  - Local Playwright `e2e/matrix/network-and-sw-faults.matrix.e2e.ts` passes `6/6` under `PORT=4174` and `VITE_E2E=1`.
- Verification command: `cd frenchpath && npm run check && npm run lint && npm run spec:validate && npm run test:unit -- --run && npm run vercel-build` (plus Playwright `e2e/matrix/network-and-sw-faults.matrix.e2e.ts`)
- Files likely touched: none
- Test seams: full static, unit, dist-budget, and SW fault matrix seams
- Blocked by: Step 2.1

### Phase 3: Consecutive Ubuntu CI Proof, Spec Sync & PR Handoff
Verified when: Two consecutive `workflow_dispatch` runs of `e2e-full.yml` pass `224/224` (0 failures) on Ubuntu CI, `docs/spec/SPEC.md` and this plan's Progress record are synced and validated, and the clean PR against `main` passes all GitHub checks.
Files to touch: `docs/spec/SPEC.md`, `docs/superpowers/plans/2026-12-29-net2-ubuntu-ci-fix.md`.

#### Step 3.1: Prove stability with 2 consecutive green `e2e-full` runs on Ubuntu CI (Size: XS)
- Acceptance criteria:
  - Clean fix commit is pushed with `--force-with-lease` to `origin/fix/net2-ubuntu-sw-offline`.
  - Two sequential `gh workflow run e2e-full.yml --ref fix/net2-ubuntu-sw-offline` runs complete with `conclusion: success` (`0` failed tests across the 224-test matrix).
- Verification command: `gh workflow run e2e-full.yml --ref fix/net2-ubuntu-sw-offline` (run twice sequentially and verified via `gh run view <id> --json conclusion`)
- Files likely touched: none
- Test seams: GitHub Actions `.github/workflows/e2e-full.yml` (`ubuntu-24.04`, Chromium `161.0.8219.4`)
- Blocked by: Step 2.2

#### Step 3.2: Sync `docs/spec/SPEC.md` and plan execution record (Size: XS)
- Acceptance criteria:
  - `docs/spec/SPEC.md` §11 (and §4/§5 only if production files or unit test counts changed) accurately records the fix without touching §3 or §7.
  - This plan file's Progress table and execution record summarize the captured root cause and verified CI run IDs.
  - `npm run spec:validate` and `npm run lint` pass.
- Verification command: `cd frenchpath && npm run spec:validate && npm run lint`
- Files likely touched: `docs/spec/SPEC.md`, `docs/superpowers/plans/2026-12-29-net2-ubuntu-ci-fix.md`
- Test seams: `scripts/validate-spec.ts`
- Blocked by: Step 3.1

#### Step 3.3: Open PR against `main` and watch checks to green (Size: XS)
- Acceptance criteria:
  - `fix/net2-ubuntu-sw-offline` is rebased onto latest `origin/main` (if `main` advanced) and pushed with `--force-with-lease`.
  - PR is opened targeting `main` with the 3-part `git-sync` body (`Summary`, `Evidence`, `Merge danger`; zero AI attribution).
  - `gh pr checks <n> --watch` passes all triggered checks (`verify`, `secrets`, `Vercel`, and `e2e-full` when path-matched).
- Verification command: `gh pr checks <n> --watch`
- Files likely touched: none
- Test seams: GitHub PR checks (`ci.yml`, `e2e-full.yml`, Vercel)
- Blocked by: Step 3.2

## Decision log
| Decision | Chosen option | Why |
| --- | --- | --- |
| D1: Fix scope | Evidence-first Ubuntu CI probe before choosing production vs test fix | Avoids shipping speculative `warmLessons.ts` / `vite.config.ts` edits or masking an actual offline SW defect. |
| D2: Branch & CI loop | Isolated `.worktrees/fix-net2-ubuntu-sw-offline` off `main` + `workflow_dispatch` on `e2e-full.yml` -> PR once green | Keeps `feat/v1-1-wave-0-foundation` (PR #62) untouched and exercises the exact Ubuntu 24.04 + Chrome 161 environment without PR noise during diagnosis. |
| D3: CI artifact persistence | Write `net2-diagnostics.json` & `net2-trace.zip` to `testInfo.outputPath(...)` + `console.error` summary | `playwright.config.ts` uses the `dot` reporter on CI, which discards in-memory `testInfo.attach({ body })` buffers; `test-results/` files and stderr survive `e2e-full.yml`. |
| D4: Caught `loadLesson` error capture | Temporary `window.__fpLastLessonLoadError` assignment (no `VITE_E2E`, no `console.error`), dropped in Step 2.1 | `bundleHygiene.spec.ts` restricts `VITE_E2E` to `lib/speech/asr.ts`, `logDevWarn` is dead under `vite build`, and `console.error` stacks trip `strictGuard` in `NET-1`. |

## Not yet specified
- Phase 2 exact branch (Outcome A, B, C, or D — or a proven combination such as A + C): resolved empirically by Step 1.3's `net2-diagnostics.json` output, using the pre-approved decision matrix in `docs/superpowers/specs/2026-12-29-net2-ubuntu-ci-fix-design.md` §2 Phase B.

## Always / Never
- Always: keep work isolated in `.worktrees/fix-net2-ubuntu-sw-offline` off `main`; verify 2 consecutive green `e2e-full.yml` runs on Ubuntu CI; strip temporary probe commits before opening the PR; sync `docs/spec/SPEC.md` and pass `npm run spec:validate`; use 3-part `git-sync` PR body with zero AI attribution.
- Never: touch `feat/v1-1-wave-0-foundation` (PR #62) or other worktrees; edit `.github/workflows/e2e-full.yml`, CSP, `DB_VERSION`, `CURRENT_BACKUP_VERSION`, or `SPEC.md` §3/§7; weaken `NET-2` offline assertions; introduce `VITE_E2E` into new runtime source files.

## Progress
| Phase | Status |
| --- | --- |
| Phase 1: Worktree Bootstrap & Ubuntu CI Diagnostic Probe | Done |
| Phase 2: Root-Cause Fix & Probe Cleanup | Done |
| Phase 3: Consecutive Ubuntu CI Proof, Spec Sync & PR Handoff | Done |

## Execution Record
- **Proven root cause (Outcome C — test synchronization bug):** Zero-overhead Ubuntu CI probe run `52479981080` captured `frenchpath-lessons: 0` (`28/28` missing) and `TypeError: Failed to fetch dynamically imported module: http://localhost:4173/_app/immutable/chunks/BCzGjLWn.js`. In Playwright, `swPage.waitForFunction(async () => ...)` evaluates an `async` predicate synchronously to a truthy `Promise` and resolves at `0ms`, allowing `context.setOffline(true)` to execute before `requestIdleCallback(() => warmDeferredLessons())` fired. No runtime defect was found in `warmLessons.ts`, `vite.config.ts`, or `learn/[unitId]/+page.svelte`.
- **Fix shipped (`d2f7c28`):** Dropped temporary probe commit `81a542b` cleanly and updated `NET-2` (`frenchpath/e2e/matrix/network-and-sw-faults.matrix.e2e.ts`) to use `expect.poll` verifying `cache.match(url)?.ok === true` for every URL in `/deferred-lessons.json` inside a `try/finally` block.
- **Verification:** Local `check`, `lint`, `spec:validate`, `test:unit` (`92` files / `933` tests), `vercel-build` (`verify:dist` OK), and `network-and-sw-faults.matrix.e2e.ts` (`6/6`) passed; 2 consecutive Ubuntu CI `e2e-full` `workflow_dispatch` runs (`52484307886` and `52485703143`) passed (`208` passed, `16` skipped, `0` failed across `224` tests).
- **Follow-up FYI:** `frenchpath/e2e/helpers.ts:103` (`skipOnboardingViaIdb`) also contains an `async` predicate inside `page.waitForFunction` (benign today because the preceding IDB transaction already awaits `tx.oncomplete`); left untouched here to keep this fix laser-scoped and conflict-free with PR #62.
