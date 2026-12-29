# Review Brief — Wave 0 Diff & v1.1 Learner Experience Program Plan

**Date:** 2026-12-22  
**Branch:** `feat/v1-1-wave-0-foundation` (branched from `d11a993` `test/e2e-exhaustive-boundary-matrix`)  
**Plan Under Review:** `plans/2026-12-21-v1-1-learner-experience-program-plan.md`  
**Authoritative Spec & Design:** `docs/spec/SPEC.md`, `DESIGN.md` (ADR-11 Riviera & Terracotta), `PRODUCT.md`

## Verified Empirical Baseline (2026-12-22)

- **Git diff:** 53 tracked files modified (`+1181 / -164`), plus 3 new Wave 0 source files:
  - `frenchpath/src/lib/db/repositories/mistakes.ts`
  - `frenchpath/src/lib/db/repositories/practiceProgress.ts`
  - `frenchpath/src/routes/practice/+page.svelte`
- **Automated gates verified on `feat/v1-1-wave-0-foundation`:**
  - `npm run check`: `0 errors, 0 warnings`
  - `npm run lint`: Prettier + ESLint clean
  - `npm run test:unit -- --run`: all suites green (`db.spec.ts` 24/24, `repositories.spec.ts` 11/11, `backupSchema.spec.ts` 24/24, `migrations.spec.ts` 9/9, `backup.spec.ts` 45/45, `merge.spec.ts` 50/50, `mergeFile.spec.ts` 37/37, `contrast.spec.ts` 62/62, `localeCoverage.spec.ts`, `deferredLessons.spec.ts`, `updatePrompt.spec.ts`)
  - `npm run vercel-build` (`verify:dist`): OK (`189` precache entries, `3787.1 KiB / 4394.5 KiB` budget)
  - Playwright E2E + Tier-2 matrix (`115` runs across `responsive-orientation`, `mobile`, `i18n-locales` 13 languages, `accessibility` axe light/dark, `backup`, `sync`, `placement-and-lexicon`, `app`, `db-lifecycle-and-concurrency`, `navigation-and-mobile-ux`): `0 failed`
- **Not yet run / updated in Wave 0:** `docs/spec/SPEC.md` sync (`spec:validate`), `memory.md` update, and Wave 1–5 implementation.

## Scope of Multi-Lens Review

1. **Seat 1 — Adversarial Plan & Security Review (`adversarial-review` Mode 2 + `security-and-hardening`):**
   - Attack Wave 0 data/backup/migration/sync/CSP/SW changes and Waves 1–5 of `plans/2026-12-21-v1-1-learner-experience-program-plan.md` with concrete failure timelines, trust-boundary checks, deserialization/DoS vectors, supply-chain/dependency-intake checks, and rollback/cutover hazards.
2. **Seat 2 — Code Quality, Spec & Performance Review (`code-quality` Axis A + Axis B + `react-best-practices`):**
   - Audit every changed Wave 0 file against Hard Rules 1–3, module depth, error paths, type invariants, test assertion strength, `SPEC.md` DoD alignment, and client performance (`async-` waterfalls, `bundle-` barrel/dynamic imports, reactive subscriptions, `rendering-content-visibility`, and `js-` loop/index complexity).
3. **Seat 3 — Impeccable Design & UX Critique (`impeccable` Assessment A):**
   - Score `/practice` (`frenchpath/src/routes/practice/+page.svelte`) + 5-tab `AppNav.svelte` + Wave 2–4 planned UI contracts against Nielsen's 10 heuristics (`0–4`), the 8-item Cognitive Load checklist, `DESIGN.md` ADR-11 Riviera & Terracotta & `craft-floor.md` bans, and 3 learner personas.
