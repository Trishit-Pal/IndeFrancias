## Snapshot
- project: FrenchPath (offline-first French-learning PWA, `frenchpath/`, SvelteKit + IndexedDB)
- stack: SvelteKit 2, Vite PWA, Tailwind v4, Paraglide i18n (13 locales), idb v8, ts-fsrs v5, Playwright 1.66, Vitest
- branch: `feat/v1-1-wave-0-foundation` (rebased onto `main` `18e7f2d`, PR `#62`)
- commit: `3442a84` + docs sync (`docs/spec/SPEC.md`, `memory.md`)
- inventory: 58 units (A1–C1), 4 DELF mock exams, 10 IDB stores (`DB_VERSION=3`), backup schema v4
- gates: `spec:validate`, `check`, `lint`, `security:pins`, `content:validate`, `content:proofread:launch`, `content:proofread`, `test:unit` (93 files, 959 tests), `vercel-build`, `e2e` Tier-1 (190: 174 pass, 16 skip) + Tier-2 matrix (35/35) PASS

## Architecture Map
- App root: `frenchpath/src/routes/` (`+layout.svelte` 5-tab shell + `chrome.svelte.ts`, `/practice/+page.svelte` Quick Drill + Lexicon search, `/lexicon/+page.svelte` `?q=`/`?level=`)
- Practice & Data: `frenchpath/src/lib/practice/practiceSnapshot.ts`, `frenchpath/src/lib/db/` (`DB_VERSION=3`, `repositories/mistakes.ts`, `repositories/practiceProgress.ts`), `frenchpath/src/lib/pwa/` (`backupSchema.ts` v4, `migrations.ts` v1→v4, `merge.ts`)
- Authoritative spec & roadmap: `docs/spec/SPEC.md`, `docs/testing.md`, `plans/2026-12-21-v1-1-learner-experience-program-plan.md`, `DESIGN.md`

## Invariants & Gotchas
- No runtime backend, no in-app AI; all progress/sync is local IndexedDB or E2EE `.fpsync`.
- Never auto-reload on SW update or backup restore; hold `UpdateToast` on active sessions (`/learn/`, `/checkpoint/`, `/exam/`, `/review`, `/placement`, `/practice/dialogues/`).
- E2E on Windows host: set `PORT=4174`, `VITE_E2E=1` (for `preview-e2e-sw-bump`), `PLAYWRIGHT_HTML_OPEN=never`, and use explicit server start/stop to avoid Playwright `webServer` teardown hang.

## Last Task Brief
- Rebased `feat/v1-1-wave-0-foundation` cleanly onto `main` (`18e7f2d`) via `--onto d11a993`, resolving PR `#62` merge conflict (`0` git conflicts).
- Ran `npm ci` in `frenchpath/` picking up main's `@anthropic-ai/sdk` `1.23.0` bump cleanly.
- Verified full validation & build suite: `check`, `lint`, `spec:validate`, `security:pins`, `content:validate`, `content:proofread`, `content:proofread:launch`, `test:unit` (959 tests / 93 files), `vercel-build`, `npm audit --omit=dev --audit-level=high`, Tier-1 E2E (`174 passed, 16 skipped`), and Tier-2 matrix E2E (`35 passed`).
- Synced `docs/spec/SPEC.md` (§4 `CAP-PRACTICE` & updated rows, §5 baseline, §11 log) and `memory.md` for Wave 0 DoD.
- Next step: push `--force-with-lease`, update PR `#62`, verify CI green, and prune merged local `test/e2e-exhaustive-boundary-matrix`.
- Blockers: none; `PR #40`, Dependabot PRs, PR `#33`, and sibling worktrees left untouched.

## Next Queue
1. Implement v1.1 Wave 1 interactive Practice studios (`mistakes`, `verbs`, `faux-amis`, `dialogues`) on top of `DB_VERSION=3` (`plans/2026-12-21-v1-1-learner-experience-program-plan.md`).
2. Address `v1.0.0-beta.3` launch readiness & go/no-go items (`plans/2026-12-15-v1-0-0-ga-completeness-plan.md`).
3. Keep `docs/spec/SPEC.md` synced via `/spec-sync` at every PR DoD.
