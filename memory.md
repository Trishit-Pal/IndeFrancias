# FrenchPath — Session Memory

## Snapshot

- project: FrenchPath — offline-first French-learning PWA (A1–C1, India-first, zero backend)
- stack: SvelteKit (Svelte 5 runes, adapter-static SPA), Tailwind v4, IndexedDB (`idb`), FSRS-6 (`ts-fsrs` + `fsrs-browser`), Paraglide v3 (13 locales), `@vite-pwa/sveltekit` v2, Vosk WASM ASR, Capacitor 8, Tauri v2 (beta)
- branch: `test/e2e-exhaustive-boundary-matrix` (PR `#59` open against `origin/main` at `39bee5b`, all checks green, awaiting user merge)
- commit: `d11a993`
- version: `1.0.0-beta.3` (LIVE on `https://frenchpath.vercel.app` — verified headers, CSP, `version.json`, 28 deferred chunks, `/privacy` canonical, `/workbox-*` 404)
- inventory: 58 units (748 cards, 751 exercises; 0 `content:proofread` flags across all 58 units + 4 mock exams), 4 DELF/DALF exams (5 listening + 5 reading Qs each), 13 locales (`en`/`hi`/`hinglish` full; 10 Indic beta), 8 IDB stores (`DB_VERSION=2`, `CURRENT_BACKUP_VERSION=3`), 184 SW precache entries (`3725.0 KiB` / `4394.5 KiB` budget; 28 non-anchor B1–C1 chunks deferred to `frenchpath-lessons`), `src-tauri/Cargo.lock` committed
- gates: `spec:validate` OK (185 anchors) · `security:pins` OK (4 workflows) · `check` 0/0 · `lint` 0/0 · `test:unit` 932/932 (92 files) · `content:validate` & `proofread` OK (0 flags, blocking CI) · `vercel-build` & `verify:dist` OK · `test:e2e` 189 Tier-1 (173 pass, 16 skip) · `test:e2e:matrix` 35/35 Tier-2 (`e2e-full.yml` 224 total green on `ubuntu-24.04`)

## Architecture Map

- Spec/plans: `docs/spec/SPEC.md`, `plans/` (`README.md`, GA, hardening, CDN/arch, 2026-12-21 review)
- Docs: `DESIGN.md` (ADR-11), `docs/architecture-map.md`, `docs/launch-checklist.md`, `docs/testing.md`, `docs/content-curation.md`, `docs/android-init.md`, `docs/proofread-signoff.json`
- App root: `frenchpath/` (`vercel.json`, `static/_headers`, `svelte.config.js`, `vite.config.ts`, `src-tauri/`)
- Core domains: `src/lib/{db,path,gamification,lesson,srs,assessment,exam,pwa,sync,speech,security,platform}/`, `src/content/{packs,exams}/`
- Routes: `/`, `/learn/[unitId]`, `/review`, `/progress`, `/settings`, `/placement`, `/lexicon`, `/checkpoint/[groupId]`, `/exam/[slug]`, `/privacy`

## Invariants & Gotchas

- Constitution (`docs/spec/SPEC.md` §3): zero backend/accounts, zero runtime AI, strict `default-src 'self'` CSP (narrow Vosk `blob:`/`unsafe-eval`), native-speaker proofread gate before removing `BETA` labels, accessible non-coercive UX.
- Never auto-reload on SW update or backup/sync restore; hold update prompt on session routes (`updatePrompt.ts`).
- Keep `vercel.json` and `static/_headers` in sync (`headers.spec.ts`); keep `svelte.config.js` and `tauri.conf.json` CSP in sync. Never override `@vite-pwa/sveltekit`'s `manifestTransforms` (it strips `client/`/`prerendered/`); filter deferred chunks in `closeBundle` instead.
- Local preview/Playwright: port `4173` is busy on this host (`$env:PORT = '4174'`). Set `PLAYWRIGHT_CHROME_PATH` to `chromium-1255` on Windows (`chromium-1259` is blocked by App Control). Windows Chrome exposes `navigator.share` on secure `localhost`.
- Git push on Windows: `git -c http.sslBackend=openssl push origin <branch>`. PowerShell 5.1: no `&&`/`||`, quote `[bracket]` paths.

## Last Task Brief

- Built and verified the two-tier exhaustive Playwright E2E boundary, database, fault-injection, security, and mobile UX matrix in PR `#59` (`test/e2e-exhaustive-boundary-matrix`, commit `d11a993`, stopped before merge per D5): kept the 39 existing specs (`189` runs) as Tier-1 fast PR gate (`testIgnore: ['**/matrix/**']` unless `E2E_FULL=1`) and added 5 Tier-2 domain suites (`35` runs: `30` desktop + `5` mobile) under `frenchpath/e2e/matrix/` launched via `frenchpath/scripts/run-e2e.mjs` (direct Node invocation of `@playwright/test/cli`, zero `shell: true`), wrapped by auto-attached `strictGuard` (`fixtures.ts`) plus SHA-pinned `.github/workflows/e2e-full.yml` (trigger-path PR, Sunday cron, `workflow_dispatch`) and synced `docs/testing.md` + `docs/spec/SPEC.md`.
- Caught and fixed two genuine production accessibility bugs via the new matrix: replaced undefined `--fp-on-primary` on active `/lexicon` CEFR pills (`src/routes/lexicon/+page.svelte`) with `text-primary-foreground` (WCAG 2.1 AA serious contrast failure in light mode), and raised `tts-speed-slider` (`AudioAppearanceSection.svelte`) to `min-h-11` (`>= 44px` touch target). All PR `#59` checks green (`verify` `7m42s`, `secrets` `6s`, `e2e-full` `8m58s`, `Vercel` Preview).

## Next Queue

1. Complete manual phone QA rows in `docs/launch-checklist.md` (Chrome Android install, offline lesson/review, backup round-trip, Indic phone rendering, mic + Vosk) before public beta announcement.
2. Send `frenchpath/review-packets/` to native speakers; land edits, record `signed_off` in `docs/proofread-signoff.json`, then graduate `BETA_LEVELS` and Indic `beta: true`.
3. Plan dedicated SvelteKit 3 + `@sveltejs/adapter-static@4.0.1` migration PR (and review older open PRs `#33`, `#36`, `#38`, `#40`).
4. Bump `frenchpath/package.json` to `1.0.0`, decide custom domain (`frenchpath.in`), sync docs, push tag `v1.0.0` to trigger `release.yml`, and verify installers + `SHA256SUMS.txt`.
