## Snapshot
- project: FrenchPath (offline-first French-learning PWA, `frenchpath/`, SvelteKit + IndexedDB, live at `https://frenchpath.vercel.app`)
- stack: SvelteKit 2.70.4, Vite PWA, Tailwind v4, Paraglide i18n (13 locales), idb v8, ts-fsrs v5, Playwright 1.66, Vitest
- branch: `feat/ga-wave-2-data-safety` (GA Waves 2–6; Wave 1 merged to `main` via PR `#67`)
- commit: `869a626` + Wave 6 launch/spec/growth docs sync
- inventory: 58 units (A1–C1), 4 DELF/DALF mock exams, 3,092 studio French MP3 clips (1,546 × 2 voices via `audio-pack-v1`), 10 IDB stores (`DB_VERSION=3`), backup schema v4
- gates: `spec:validate`, `check`, `lint`, `security:pins`, `security:audit`, `content:validate`, `content:proofread:launch`, `content:proofread`, `test:unit` (100 files, 987 tests), `vercel-build` (3,871.0 KiB / 4,394.5 KiB precache, 0 `/audio/*` leaks), E2E (196 Tier-1 + 35 Tier-2 matrix = 231 total)

## Architecture Map
- App root: `frenchpath/src/routes/` (`+layout.svelte` 5-tab shell, `+page.svelte` + `HomeBanners`/`HomeCompanionRail`, `/learn/[unitId]` + `LessonStatusStage`/`LessonIntroStage`/`LessonBridgeQuiz`, `/practice` + `QuickDrillStage`/`MistakeInboxStage`, `/lexicon`, `/settings`)
- Audio & Speech: `frenchpath/src/lib/audio/` (`audioManifest.ts`, `audioManifestData.json`, `audioSource.ts`, `tts.ts`), `frenchpath/scripts/fetch-audio-pack.mjs`, `frenchpath/scripts/lib/safeTarExtract.mjs`, `frenchpath/src/lib/settings/OfflineAudioPacksCard.svelte`
- Practice, Data & Security: `frenchpath/src/lib/practice/` (`practiceSnapshot.ts`, `mistakeCapture.ts`), `frenchpath/src/lib/pwa/` (`persist.ts` 3-day iOS nudge, `backupSchema.ts` v4), `frenchpath/src/lib/platform/` (`backup.ts` Web Share, `diagnostics.ts`), `frenchpath/scripts/verify-audit.mjs`
- Authoritative docs: `docs/spec/SPEC.md`, `PRODUCT.md`, `docs/launch-checklist.md`, `docs/growth/first-customers-cohort-1.md`, `docs/testing.md`, `DESIGN.md`

## Invariants & Gotchas
- No runtime backend, no in-app AI; all progress/sync is local IndexedDB or E2EE `.fpsync`.
- Never auto-reload on SW update or backup restore; hold `UpdateToast` on active sessions (`/learn/`, `/checkpoint/`, `/exam/`, `/review`, `/placement`, `/practice/dialogues/`).
- Studio audio (`frenchpath/static/audio/`) is gitignored and SHA-256 fetched from GitHub Release `audio-pack-v1` via `npm run audio:fetch` (included in `vercel-build`, `build:cap`, `build:desktop`); `verify:dist` enforces 0 `/audio/` or `.mp3` entries in `sw.js`.
- Invariant 5: all 58 units and 4 mock exams stay `(beta)` until human native-speaker sign-off in `docs/proofread-signoff.json`.
- E2E on Windows host: set `PORT=4174`, `PLAYWRIGHT_HTML_OPEN=never`, `PLAYWRIGHT_CHROME_PATH` and manage `vite preview` start/stop inside the same command.

## Last Task Brief
- Completed production-grade Web PWA GA Waves 0–6: merged Wave 0 PRs (`#66`, `#62`) and Wave 1 supply-chain hardening + GitHub `Protect main` ruleset (`31084721`) via PR `#67`.
- Wave 2: tightened iOS WebKit browser-tab backup nudge to 3 days with Add-to-Home-Screen hint (`persist.ts`, `HomeBanners`), added Web Share Level 2 file export (`platform/backup.ts`), and split `DataPortabilitySection`, `routes/+page.svelte`, and `routes/learn/[unitId]/+page.svelte`.
- Wave 3: synthesized and released 3,092 studio French MP3 clips (Kokoro-82M `ff_siwis` + Piper `fr_FR-mls-medium`, release `audio-pack-v1`), built traversal-proof extractor (`safeTarExtract.mjs`), synchronous manifest lookup, per-CEFR offline pack downloads (`OfflineAudioPacksCard`), immutable `/audio/*` headers, and 0-leak `verify:dist`.
- Wave 4–5: wired live Mistake Inbox capture (`mistakeCapture.ts`) + `/practice` retry-to-clear runner (`MistakeInboxStage`), upgraded Onboarding Step 1 to Persuade mode (`OnboardingWelcomeStep`), and added `VITE_PUBLIC_FEEDBACK_FORM_URL` + allowlisted 8-field non-PII diagnostic copy (`diagnostics.ts`).
- Wave 6: cleaned `PRODUCT.md` with positioning brief, exported human reviewer packets (`content:export-review`), wrote verified public-post Cohort 1 outreach plan (`docs/growth/first-customers-cohort-1.md`), and synced `docs/launch-checklist.md`, `docs/spec/SPEC.md`, and `memory.md`.
- Verified: `100` unit files / `987` tests, `security:audit`, `security:pins`, `spec:validate`, `content:validate`, `content:proofread`, `check` (0/0), `lint`, `vercel-build` (`3,871.0 KiB` precache), `impeccable detect` (`[]`), and targeted GA E2E suites.
- Next step: rebase `feat/ga-wave-2-data-safety` onto `main` (dropping merged Wave 1 commit), open GA PR, confirm CI/E2E/Vercel checks green, and land on `main`.
- Blockers: none; manual phone QA, Vercel `VITE_PUBLIC_FEEDBACK_FORM_URL` env var, native-speaker proofread sign-off, and human-sent Cohort 1 outreach remain human steps in `docs/launch-checklist.md`.

## Next Queue
1. Set `VITE_PUBLIC_FEEDBACK_FORM_URL` in Vercel Project Settings and complete real Android/iOS manual QA rows in `docs/launch-checklist.md`.
2. Execute Day 1–7 manual outreach in `docs/growth/first-customers-cohort-1.md` and collect native-speaker sign-off in `docs/proofread-signoff.json`.
3. Implement v1.1 Practice studios (`verbs`, `faux-amis`, `dialogues`) and post-GA `vosk-browser` -> `onnxruntime-web` CSP milestone (`docs/ml-roadmap.md`).
