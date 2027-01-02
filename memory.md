## Snapshot
- project: FrenchPath (offline-first French-learning PWA, `frenchpath/`, SvelteKit + IndexedDB, live at `https://frenchpath.vercel.app`)
- stack: SvelteKit 2.70.4, Vite PWA, Tailwind v4, Paraglide i18n (13 locales), idb v8, ts-fsrs v5, Playwright 1.66, Vitest
- branch: `fix/ga-pr69-review-remediation` (follow-up remediation PR against `main` after PR `#69` squash-merged at `222b8b2`)
- commit: `222b8b2` (`main`) + GA review remediation (`L1`–`L7`, `D1`–`D2`)
- inventory: 58 units (A1–C1), 4 DELF/DALF mock exams, 3,092 studio French MP3 clips (1,546 × 2 voices via `audio-pack-v1`), 10 IDB stores (`DB_VERSION=3`), backup schema v4
- gates: `spec:validate`, `check`, `lint`, `security:pins`, `security:audit`, `content:validate`, `content:proofread:launch`, `content:proofread`, `test:unit` (100 files, 991 tests), `vercel-build` (3,871.0 KiB / 4,394.5 KiB precache, 0 `/audio/*` leaks), E2E (196 Tier-1 + 35 Tier-2 matrix = 231 total)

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
- Executed adversarial, code-quality, and auth review of GA PR `#69` (squash-merged on `main` at `222b8b2`) and shipped full `L1`–`L7` + `D1`–`D2` remediation on `fix/ga-pr69-review-remediation`.
- Audio (`L1`, `L3`): unified `AUDIO_PACK_CACHE_NAME = 'frenchpath-audio'` (`maxEntries: 3200` in `vite.config.ts`, legacy `'fp-audio-packs'` fallback), wired pre-SW-claim `matchCachedStudioClip` -> revocable `blob:` playback fallback in `tts.ts`, made `probeStudioAudioAvailable` per-voice and retry-safe, and added Airplane-Mode SW playback verification in `e2e/tts.e2e.ts`.
- Practice & UI (`D1`, `L2`, `L4`, `L5`): filtered `loadPracticeSnapshot()` `activeMistakes` to unlocked units via `computeUnitStatesWithGates` while preserving locked rows in IndexedDB; hardened `MistakeInboxStage` (`resolveMistake` direct import, `checking` guard, post-commit `clearedCount`), `OnboardingWizard` (cross-step `saveError` alert), `SyncMergeCard` (`syncExporting` guard), and `OfflineAudioPacksCard` (single sequence-guarded `$effect` refresh).
- Security & Docs (`L6`, `L7`, `D2`): rejected credentialed `https://user:pass@...` URLs in `resolvePublicFeedbackUrl` (`diagnostics.ts`), extended `auditPolicy.mjs` + `verify-audit.mjs` to detect root/source `middleware.*` and `proxy.*` handlers, updated `docs/launch-checklist.md` native `.apk`/`.exe` bundle size range to `~105–140 MB`, and synced `docs/spec/SPEC.md` (`991` unit tests across `100` files).
- Next step: obtain final human sign-off and merge the `fix/ga-pr69-review-remediation` follow-up PR into `main`, then complete real-device QA and `VITE_PUBLIC_FEEDBACK_FORM_URL` configuration in `docs/launch-checklist.md`.
- Blockers: none; follow-up remediation PR merge is held open for final human sign-off (`D3`).

## Next Queue
1. Set `VITE_PUBLIC_FEEDBACK_FORM_URL` in Vercel Project Settings and complete real Android/iOS manual QA rows in `docs/launch-checklist.md`.
2. Execute Day 1–7 manual outreach in `docs/growth/first-customers-cohort-1.md` and collect native-speaker sign-off in `docs/proofread-signoff.json`.
3. Implement v1.1 Practice studios (`verbs`, `faux-amis`, `dialogues`) and post-GA `vosk-browser` -> `onnxruntime-web` CSP milestone (`docs/ml-roadmap.md`).
