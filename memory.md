## Snapshot
- project: FrenchPath (offline-first French-learning PWA, `frenchpath/`, SvelteKit + IndexedDB, live at `https://frenchpath.vercel.app`)
- stack: SvelteKit 2.70.4, Vite PWA, Tailwind v4, Paraglide i18n (13 locales), idb v8, ts-fsrs v5, Playwright 1.66, Vitest
- branch: `feat/universal-device-ux` (universal multi-device UI/UX upgrade off `main` `07aa3ea` after PRs `#69` & `#70` merged)
- commit: `07aa3ea` (`main`) + Waves 1–5 universal device & resolution UX upgrade
- inventory: 58 units (A1–C1), 4 DELF/DALF mock exams, 3,092 studio French MP3 clips (1,546 × 2 voices via `audio-pack-v1`), 10 IDB stores (`DB_VERSION=3`), backup schema v4
- gates: `spec:validate`, `check`, `lint`, `security:pins`, `security:audit`, `content:validate`, `content:proofread:launch`, `content:proofread`, `test:unit` (100 files, 995 tests), `vercel-build` (0 `/audio/*` leaks), E2E (201 Tier-1 + 35 Tier-2 matrix = 236 total)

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
- PRs `#69` (`222b8b2`) and `#70` (`07aa3ea`) merged to `main`; shipped universal multi-device, screen-dimension, resolution, and input-modality UI/UX upgrade across Waves 1–5 on `feat/universal-device-ux`.
- Wave 1 (4-tier adaptive shell): added `80px` labeled left Navigation Rail (`600–1023px`, `h > 500px`) for foldables, portrait tablets, and compact Tauri `760×560` windows, wired `html.fp-keyboard-open` bottom-nav hiding, and expanded `viewportGeometry.ts` (`medium-rail`, `ultrawide`, `dualHorizontalSegments`, `dpr`).
- Wave 2 (device-adaptive study stage): added `.fp-study-actions` coarse-pointer portrait thumb-zone CTA dock, `8px`-gap `48px` keyboard-scrollable `FrenchAccentBar`, `<600px` portrait bottom-sheet `<Modal>`, `2×2` concise MCQ/bridge grids, `r` audio replay (`isShortcutKey`), and fine-pointer `?` `ShortcutHelpPopover` (13 locales).
- Wave 3 (studio layouts): 2-col `/practice` bento (`horizontal-viewport-segments: 2`), 3-col `/lexicon` (`>=1280px`) + sticky toolbar, sticky left `/settings` TOC (`>=1024px`), and 2-col Writing/Speaking split desk in `MockExamRunner`.
- Wave 4–5 (resolution & verification): migrated fixed `px` type scales to `rem`, enforced `48px` touch targets and `>=16px` inputs on `pointer: coarse`, removed duplicate `<meta name="theme-color">` from `+layout.svelte`, added `@media (prefers-contrast: more)` AAA muted tokens, expanded `e2e/responsive-orientation.e2e.ts` to 10 devices + Dynamic Type / soft-keyboard / `theme-color` / bottom-sheet checks, and synced `DESIGN.md` + `docs/spec/SPEC.md`.
- Next step: merge the `feat/universal-device-ux` PR after CI green, then complete real-device phone QA and `VITE_PUBLIC_FEEDBACK_FORM_URL` in `docs/launch-checklist.md`.
- Blockers: none.

## Next Queue
1. Set `VITE_PUBLIC_FEEDBACK_FORM_URL` in Vercel Project Settings and complete real Android/iOS manual QA rows in `docs/launch-checklist.md`.
2. Execute Day 1–7 manual outreach in `docs/growth/first-customers-cohort-1.md` and collect native-speaker sign-off in `docs/proofread-signoff.json`.
3. Implement v1.1 Practice studios (`verbs`, `faux-amis`, `dialogues`) and post-GA `vosk-browser` -> `onnxruntime-web` CSP milestone (`docs/ml-roadmap.md`).
