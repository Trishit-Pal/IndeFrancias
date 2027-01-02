# Universal Multi-Device, Screen-Dimension & Modality UI/UX Plan

Branch: `feat/universal-device-ux` (off `origin/main` `07aa3ea`)

## Phases

### Wave 1: 4-Tier Adaptive Navigation Shell, Foldable Geometry & Soft-Keyboard Chrome (Size: M)
- Verified when: `viewportGeometry.spec.ts` covers all 7 tiers (`cover`, `phone`, `landscape-rail`, `medium-rail`, `desktop`, `wide`, `ultrawide`) and `AppNav.svelte` / `tokens.css` / `+layout.svelte` render the `80px` labeled left rail across `600–1023px` (`h > 500px`) and hide portrait bottom nav when `html.fp-keyboard-open`.
- Files: `frenchpath/src/lib/platform/viewportGeometry.ts`, `frenchpath/src/lib/platform/viewport.svelte.ts`, `frenchpath/src/lib/theme/tokens.css`, `frenchpath/src/lib/shell/AppNav.svelte`, `frenchpath/src/routes/+layout.svelte`, `frenchpath/src/lib/components/UpdateToast.svelte`, `frenchpath/src/routes/+page.svelte`
- Blocked by: none

### Wave 2: Device-Adaptive Study Stage, Bottom-Sheet Modals & Fine-Pointer Shortcuts (Size: M)
- Verified when: coarse-pointer portrait phones dock study CTAs in `.fp-study-actions`, `FrenchAccentBar` uses `8px` gaps and single-row scroll under `fp-keyboard-open`, `Modal.svelte` morphs to a bottom sheet on `<600px` portrait, `McqExercise` / `LessonBridgeQuiz` use `2x2` grids for concise choices, and fine-pointer desktops support `r` audio replay + `?` shortcut help (`ShortcutHelpPopover.svelte`, 13 locales).
- Files: `frenchpath/src/routes/layout.css`, `frenchpath/src/routes/learn/[unitId]/+page.svelte`, `frenchpath/src/routes/checkpoint/[groupId]/+page.svelte`, `frenchpath/src/lib/practice/MistakeInboxStage.svelte`, `frenchpath/src/lib/srs/FlipReviewCard.svelte`, `frenchpath/src/lib/srs/ContextCard.svelte`, `frenchpath/src/lib/lesson/exercises/{McqExercise,ListeningExercise,DictationExercise}.svelte`, `frenchpath/src/lib/lesson/LessonBridgeQuiz.svelte`, `frenchpath/src/lib/components/{FrenchAccentBar,Modal}.svelte`, `frenchpath/src/lib/shell/ShortcutHelpPopover.svelte`, `frenchpath/messages/*.json`
- Blocked by: Wave 1

### Wave 3: Large-Screen, Foldable & Multi-Column Studio Layouts (Size: M)
- Verified when: `/practice` renders 2-col Mistake Inbox + Quick Drill bento (`>=768px`, foldable hinge-safe gap), `/lexicon` scales 1/2/3 cols (`640px` / `1280px`) with sticky desktop filters, `/settings` uses a sticky left TOC rail (`>=1024px`), and `MockExamRunner` uses a 2-col Writing/Speaking split desk (`>=1024px`).
- Files: `frenchpath/src/routes/practice/+page.svelte`, `frenchpath/src/routes/lexicon/+page.svelte`, `frenchpath/src/routes/settings/+page.svelte`, `frenchpath/src/lib/exam/MockExamRunner.svelte`
- Blocked by: Wave 1

### Wave 4: Dynamic Type (`rem`), `48px` Coarse Targets, Single `theme-color` & Sunlight Contrast (Size: M)
- Verified when: fixed `px` type scales migrate to `rem` (`>=0.6875rem` floor), `@media (pointer: coarse)` enforces `3rem` (`48px`) targets and `>=16px` inputs, `+layout.svelte` drops the duplicate `<meta name="theme-color">`, and `@media (prefers-contrast: more)` + `forced-colors` tokens pass `contrast.spec.ts`.
- Files: `frenchpath/src/lib/theme/tokens.css`, `frenchpath/src/routes/layout.css`, `frenchpath/src/lib/path/{VoyageHero,VoyageDesktopRail,VoyageMobileRail,VoyageLegList}.svelte`, `frenchpath/src/routes/+layout.svelte`, `frenchpath/src/lib/theme/apply.ts`, `frenchpath/static/theme-init.js`
- Blocked by: Waves 1–3

### Wave 5: Multi-Device Tests, Spec Sync & Full Gate Verification (Size: M)
- Verified when: `spec:validate`, `check`, `lint`, `security:pins`, `security:audit`, `test:unit`, `vercel-build`, `impeccable detect`, and expanded 10-device + Dynamic-Type + soft-keyboard + theme-color Playwright E2E pass locally and on GitHub CI.
- Files: `frenchpath/src/lib/platform/viewportGeometry.spec.ts`, `frenchpath/src/lib/theme/{apply,contrast}.spec.ts`, `frenchpath/e2e/responsive-orientation.e2e.ts`, `DESIGN.md`, `docs/spec/SPEC.md`, `memory.md`
- Blocked by: Waves 1–4

## Decision Log

| Decision | Chosen Option | Why |
| --- | --- | --- |
| Scope | Full universal 5-wave pass | Covers phones, foldables, tablets, Tauri desktop, and QHD/4K ultrawide coherently |
| Mid-width Nav (`600–1023px`) | `80px` Labeled Left Rail | Eliminates `760px` Tauri bottom-bar drop and `768–920px` Indic top-bar crowding |
| Study Ergonomics | Device-adaptive thumb-zone + fine-pointer shortcuts | Stabilizes one-handed portrait phone ergonomics without adding clutter to desktops |
| Resolution & Contrast | `rem` Dynamic Type + `48px` coarse + single `theme-color` + `prefers-contrast: more` | Honors OS font scaling, Android `48dp` targets, dark PWA chrome, and bright outdoor readability |

## Progress

| Phase | Status |
| --- | --- |
| Wave 1 | Done |
| Wave 2 | Done |
| Wave 3 | Done |
| Wave 4 | Done |
| Wave 5 | Done |
