# FrenchPath — Engineering Architecture Map

> Read this first. A concise map of the codebase + decision log so a new session orients
> without re-exploring. Last revised 2026-12-15.

## Repo layout
```
IndeFrancias/
├── frenchpath/            # THE product — SvelteKit + Svelte 5 + Tailwind v4 PWA (offline-first)
│   └── src-tauri/         # Windows desktop shell (Tauri v2, beta)
├── docs/                  # product + eng docs (spec/SPEC.md, adr/, prd, mobile-architecture, ...)
└── (android/, ios/)       # Capacitor native projects
```

## `frenchpath/` stack
Svelte 5 (runes, forced via `svelte.config.js`), SvelteKit + `@sveltejs/adapter-static` (SPA, fallback `200.html`→`index.html` for Capacitor/Tauri), Tailwind v4 (`@tailwindcss/vite`), TypeScript, Vite, `@vite-pwa/sveltekit` 2 (Workbox SW, ADR-10), Paraglide i18n, `ts-fsrs`, `fsrs-browser`, `vosk-browser`, `idb`, Vitest, Playwright. **No backend.**

## `src/lib/` domains
| Domain | Path | Responsibility |
|---|---|---|
| **Data** | `db/` | IndexedDB schema + repos (`settings`, `progress`, `srs`, `reviewLog`, `stats`, `streak`, `skillProfile`, `assessments`) + `errors.ts` (quota & restricted-storage classification). |
| **SRS** | `srs/` | FSRS-6 spaced repetition (`ts-fsrs`) + on-device weight optimizer (`fsrs-browser`), contextual review, leech rescue, tricky-word practice. |
| **Lesson** | `lesson/` | `engine.ts` (grading, scoring), `complete.ts`, `gates.ts` / `progression.ts` (unit & checkpoint gating), `rubric.ts`, `exercises/*` (12 types). |
| **Content** | `content/` | `loader`, `schema`, `lexicon`, `lexiconIndex.ts` + `LexiconCard.svelte` (searchable offline vocabulary index), `gloss` (native-language bridges), `packs/` (58 A1–C1 JSON units), `exams/` (DELF/DALF). |
| **Assessment** | `assessment/` | `checkpoint.ts`, `placement.ts` + `PlacementResultCard.svelte` (12-question adaptive A1–B2 placement quiz), `tiers.ts` (gates g1..g16, milestones mA1..mC1, passed-ids, XP awards). |
| **Gamification** | `gamification/` | `streak`, `activity`, `progressSnapshot.ts`, `learningAnalytics.ts`, `stamps.ts` + `PassportStamps`, `TodayCard`, `WeeklyPostcard`, `XpWeekChart`, `ActivityHeatmap`, `ReviewForecastChart`, `MemoryHealthCard`, `CefrMasteryCard`, `skillProfileUpdate`, `adaptiveSuggestions`. |
| **Audio & Speech** | `audio/` `speech/` | `tts.ts` (Web Speech → native plugin), `RecordCompare.svelte`, on-device Vosk ASR (`modelSource.ts`, `asr.ts`, `score.ts`, `recordAndScore.ts`). |
| **PWA & Sync** | `pwa/` `sync/` | `backup.ts` / `backupSchema.ts` / `merge.ts`, `crypto.ts` / `mergeFile.ts` (E2EE sync), `persist.ts`, `revisionNotify.ts`, `updatePrompt.ts`, `installPrompt.ts` / `installState.svelte.ts`, `wipeLocalData.ts`. |
| **i18n & Profile** | `i18n/` `profile/` | `languages.ts` (13-locale registry), `formatters.ts`, `types`, `goalCopy`, `frenchTips`. |
| **Theme & Shell** | `theme/` `shell/` `stores/` | `apply.ts` (+ zero-flash `static/theme-init.js`), `tokens.css` / `animations.css` / `characters.css` (**Riviera & Terracotta**, ADR-11), `AppNav.svelte` (3-tier shell: bottom bar, short-landscape 64px left rail, tablet-to-ultrawide sticky top bar), `chrome.svelte.ts`, `dueBadge.ts`, `online.svelte.ts`. |
| **Exam** | `exam/` | `MockExamRunner.svelte`, `MockExamLoader.svelte`, `ExamHeader.svelte`, `ExamTimer.svelte`, `completeExam.ts`, `score.ts`, `types.ts`. |
| **Path, Settings & UI** | `path/` `settings/` `components/` `celebration/` `share/` | `VoyageMap` (`VoyageHero`, `VoyageRouteRail` -> `VoyageDesktopRail`/`VoyageMobileRail`, `VoyageLegList`, `CityGlyph`, `routePath`), `homeSnapshot.ts`, `legGroups`, `JourneySky`, Settings sections (`LearningPrefsSection`, `AudioAppearanceSection`, `DataPortabilitySection`, `UpdatesAndResetSection`), SVG medallions (Mira/Léo/Coco), `DailyRitual`, `ExitGuard`, `Modal`, `InfoBanner`, `FrenchAccentBar`, `CelebrationOverlay`, `shareCard.ts`. |
| **Platform & Security** | `platform/` `security/` `utils/` | Capacitor/Tauri/web seam (`shell.ts`, `haptics.ts`, `updates.ts`, `backup.ts`, `logger.ts`, `viewport.svelte.ts`, `viewportGeometry.ts`), header & bundle hygiene specs, `seededShuffle.ts`, `accentInsert.ts`, `digitKey.ts`, `date.ts`. |

## Routes (`src/routes/`)
`/` home (Riviera atlas + 3-tier adaptive shell: portrait bottom bar, short-landscape 64px left rail, tablet-to-ultrawide sticky editorial top bar) · `/learn` (redirects to `/`) · `/learn/[unitId]` lesson · `/review` FSRS (`FlipReviewCard`, `ContextCard`) · `/progress` L'Atelier / Progress · `/lexicon` searchable offline vocabulary dictionary · `/placement` adaptive CEFR placement check · `/settings` · `/privacy` · `/checkpoint/[groupId]` · `/exam/{delf-a2,delf-b1,delf-b2,dalf-c1}`. Global chrome + nav in `+layout.svelte` + `AppNav.svelte`; global CSS `routes/layout.css`.

## Cross-cutting
- **i18n** — paraglide; messages in `messages/{locale}.json` (13 locales: en, hi, hinglish, bn, ta, te, kn, mr, gu, pa, ml, or, as; base `en`; the one list is `src/lib/i18n/languages.ts`). Generated code in `src/lib/paraglide` (**gitignored**, regen on build).
- **CSP** — strict, in `svelte.config.js` (`default-src 'self'`). Blocks CDN fonts → fonts self-hosted via `@fontsource` (see ADR-5). e2e enforces "no CSP violations."
- **Offline** — bundled assets + SW; IndexedDB on-device; no network for core flows.
- **Testing** — Vitest unit (`src/**/*.spec.ts`), Playwright e2e (`e2e/*.e2e.ts`, builds + previews on :4173). Authoritative counts live in `docs/spec/SPEC.md` §5.

## Invariants (do not break)
1. Don't modify `db/`, `srs/`, `lesson/engine.ts`, `pwa/backup*.ts` logic without explicit intent + the offline-data-safety review.
2. Preserve every `data-testid` the e2e suite uses (e.g. `unit-card`, `path-scene`, `streak-badge`, `daily-goal`, `feedback`, `[data-grade]`, exam/settings ids). Settings controls must stay real `<select>`/`<input>` (e2e uses `selectOption`/`check`).
3. Keep `default-src 'self'` CSP intact; no runtime CDN requests; fonts stay self-hosted (not `data:`-inlined).
4. Honor reduce-motion; keep accessibility (focus rings, `aria-live`, ≥44px targets).
5. Every change ends green: `npm run check` (0/0) + `npm run lint` + unit + e2e.

## Commands (run in `frenchpath/`)
`npm run dev` · `npm run build` · `npm run check` · `npm run lint` / `format` · `npx vitest run` · `npx playwright test` · (Phase 1+) `npx cap sync` / `cap run android|ios`.

## Decision log (ADRs)
- **ADR-1 Offline-first, no-backend, no-account.** On-device IndexedDB; JSON export/import for backup + transfer. Rationale: India connectivity/data-cost + privacy moat. Status: accepted.
- **ADR-2 FSRS via `ts-fsrs`.** Modern spaced-repetition over SM-2. Status: accepted.
- **ADR-3 adapter-static SPA.** No SSR/runtime server; `paths.relative:false`; SPA fallback. Enables Capacitor wrap. Status: accepted.
- **ADR-4 Strict CSP (`default-src 'self'`).** Security hardening; no external runtime requests. Status: accepted.
- **ADR-5 Self-hosted fonts (`@fontsource`).** CSP blocks CDN fonts; Vite `assetsInlineLimit` excludes fonts so they aren't CSP-forbidden `data:` URIs. Status: accepted. (memory: `frenchpath-csp-fonts`)
- **ADR-6 "Le Grand Voyage" UI.** Warm Mumbai→Paris journey + characters; tokens in `theme/`. Status: superseded by ADR-8.
- **ADR-7 Mobile via Capacitor (not React Native).** Wrap the PWA → web+Android+iOS one codebase; RN prototype removed. Status: accepted. (memory: `frenchpath-mobile-capacitor`; plan: `~/.claude/plans/lovely-twirling-nest.md`)
- **ADR-8 "L'Indigo Express" design system.** One token contract (light + complete dark) in `theme/tokens.css`; accent tokens are fills, text uses `-text` siblings (`contrast.spec.ts` enforces AA); inline-SVG icon registry; SVG `VoyageMap`; shared `Modal` (native `<dialog>`) / `InfoBanner` / `IconButton`; variable fonts. Status: superseded by ADR-11. Full record: [`docs/adr/0008-indigo-express-design-system.md`](adr/0008-indigo-express-design-system.md).
- **ADR-9 Sync merge keeps earned progress.** Device-to-device merge is no longer uniform "newest wins": a passed checkpoint beats a later failed attempt; streaks join across devices; sync files dated more than 24 h ahead are refused whole; sync import takes a safety copy first, never auto-reloads and locks its preview while importing. No database or backup-format change. Status: accepted. Full record: [`docs/adr/0009-sync-merge-keeps-progress.md`](adr/0009-sync-merge-keeps-progress.md).
- **ADR-10 Service-worker build on @vite-pwa/sveltekit 2.** `withPwa` (on `@unplugin-pwa/*`) replaces `SvelteKitPWA()`; the generated worker keeps version 1 behaviour, with three changed defaults pinned in `vite.config.ts` (skip oversized files, clean up outdated caches, no missing asset entries). Unblocks SvelteKit 3. Status: accepted. Full record: [`docs/adr/0010-service-worker-build-on-vite-pwa-sveltekit-2.md`](adr/0010-service-worker-build-on-vite-pwa-sveltekit-2.md).
- **ADR-11 "Riviera & Terracotta" design system.** Warm Mediterranean Studio palette (sun-baked linen, warm espresso ink, verdigris primary actions, terracotta progress, charcoal-espresso dark theme), self-hosted Newsreader + Plus Jakarta Sans + DM Mono, architectural stoneware geometry (`16px` cards / `12px` buttons), 64px sticky desktop editorial top bar (`+layout.svelte`), bespoke minimal SVG medallions (`Mira`, `Léo`, `Coco`), sunlit linen `JourneySky` wash, and Riviera cartographic `VoyageMap`. Status: accepted (supersedes ADR-8). Full record: [`docs/adr/0011-riviera-terracotta-design-system.md`](adr/0011-riviera-terracotta-design-system.md).

## See also
`docs/product/prd.md`, `docs/product/mobile-architecture.md`, `docs/product/gtm-launch.md`, `docs/data-sovereignty.md`, `docs/content-curation.md`, `docs/ml-roadmap.md`, `docs/testing.md`, `docs/launch-checklist.md`.
