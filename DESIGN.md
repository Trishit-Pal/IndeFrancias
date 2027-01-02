# Design System — Riviera & Terracotta (FrenchPath)

> Single source of truth for FrenchPath's active visual contract (ADR-11, superseding L'Indigo Express / ADR-8). Every token lives in [tokens.css](frenchpath/src/lib/theme/tokens.css), every layout primitive in [layout.css](frenchpath/src/routes/layout.css), and every text/surface contrast pair is enforced automatically by [contrast.spec.ts](frenchpath/src/lib/theme/contrast.spec.ts).

## Visual Direction

**Warm Mediterranean Studio** — sun-baked linen, warm espresso ink, verdigris-teal primary actions, terracotta progress accents, hairline-first stoneware cards, and a warm charcoal-espresso night theme. Calm, adult, literary, and 100% offline-first under strict `default-src 'self'` CSP.

## Palette & Role Discipline

| Role           | Token                                   | Light                 | Dark                  | Rule                                                       |
| -------------- | --------------------------------------- | --------------------- | --------------------- | ---------------------------------------------------------- |
| Canvas         | `--fp-canvas`                           | `#f7f3ec`             | `#14110f`             | Sun-baked linen / charcoal-espresso                        |
| Surface        | `--fp-paper`                            | `#fdfbf7`             | `#1d1916`             | Stoneware card & opaque nav surface                        |
| Inset          | `--fp-cream` / `--fp-paper-warm`        | `#efe9de` / `#e7dfd1` | `#181412` / `#27221d` | Track fills, subtle containers                             |
| Ink            | `--fp-ink` / `--fp-ink-soft`            | `#1f1916` / `#3d3530` | `#f4efe6` / `#d6cec2` | Headings, body, unified focus rings                        |
| Muted          | `--fp-muted`                            | `#5e544d`             | `#aba093`             | Secondary labels (≥ 6.6:1 AA)                              |
| Primary Action | `--fp-primary` (`--fp-jaipur-text`)     | `#0d635c`             | `#42c2b5`             | **Verdigris acts** — buttons, active links, due badge      |
| Primary Tint   | `--fp-jaipur-light`                     | `#e3f3f0`             | `#183330`             | Active nav wash, selected options, skill chips             |
| Progress / XP  | `--fp-terracotta` / `--fp-saffron-text` | `#c86432` / `#93431c` | `#e58e58` / `#e58e58` | **Terracotta rewards** — XP bars, goal ring, route line    |
| Success        | `--fp-sage` / `--fp-sage-text`          | `#5b8552` / `#3d6336` | `#8ab87e` / `#8ab87e` | Olive confirmations, heatmap ramp, mastered checks         |
| Info           | `--fp-seine` / `--fp-seine-text`        | `#2b608e` / `#214e75` | `#72a8d8` / `#8ec0eb` | Coastal blue notes, streak freezes, links                  |
| Formal Slate   | `--fp-navy` + `--fp-ivory`              | `#2a231e` + `#f5efe4` | `#2e2722` + `#f5efe4` | Exam headers & `.fp-data-card` (stays dark in both themes) |
| Error          | `--fp-error` / `--fp-error-text`        | `#bf3b32` / `#a22c24` | `#e2746c` / `#ee8b84` | Clay crimson validation & danger zone                      |

**One Action Colour Rule:** Verdigris acts; Terracotta rewards; Olive confirms; Coastal Blue informs. Never mix action and reward roles. Raw fills (`--fp-saffron`/`--fp-terracotta`, `--fp-sage`) are never used as body text; text always uses the `-text` cut.

## Typography

All fonts are self-hosted via `@fontsource` (zero CDN requests):

- **Display & French quotes (`--fp-font-display`):** `Newsreader Variable` (`wght` + `wght-italic`, SIL OFL 1.1).
- **UI & body (`--fp-font-ui`):** `Plus Jakarta Sans Variable` (`wght`, SIL OFL 1.1), cascading to system `Noto Sans <Script>` per `html[lang]` for all 11 Indic scripts.
- **Tabular figures & eyebrows (`--fp-font-mono`):** `DM Mono` (`400` + `500`, `font-variant-numeric: tabular-nums`).
- **Devanagari glosses (`--fp-font-hindi`):** `Tiro Devanagari Hindi` (`400`).

Indic scripts (`bn`, `ta`, `te`, `kn`, `gu`, `pa`, `ml`, `or`, `as`, `hi`, `mr`) automatically relax body line-height to `1.65`, display line-height to `1.3`, and remove uppercase/tracking on eyebrows and stat labels.

## Geometry, Elevation & Navigation

- **Stoneware radii:** Cards `16px` (`--fp-r-xl`), buttons / icon buttons / grade buttons / inputs `12px` (`--fp-r-md`), compact badges/chips/tracks/jump pills `999px` (`--fp-r-pill`).
- **Elevation:** Hairline-first `1px` `--fp-border` boundaries with warm espresso ambient depth (`--fp-elevation-1..3`). No glassmorphism, no backdrop blur on persistent chrome (only the modal dialog scrim blurs).
- **Focus, touch, contrast & browser surfaces:** Unified `outline: 2px solid var(--fp-ink); outline-offset: 2px` across buttons, inputs, nav links, and `.fp-focus-within` wrappers around `sr-only` radio/file inputs. Minimum `44px` targets on fine pointers (`@media (pointer: coarse)` upgrades controls and inputs to Android Material `48px` / `3rem` with `8px` gaps and `>=16px` input font-size against iOS Safari auto-zoom), `touch-action: manipulation`, and `@media (hover: hover) and (pointer: fine)` guarding custom `:hover` styles and desktop shortcut hints (`?` legend + `r` audio replay). All editorial type scales use `rem` (`>=0.6875rem` / `11px` floor) for OS `100%–200%` Dynamic Type. `@media (prefers-contrast: more)` sharpens outdoor-sunlight hairline borders (`34%–38%` ink mix) and boosts muted text past WCAG AAA (`>=7:1`) in both themes; `@media (forced-colors: active)` aligns borders to `CanvasText`. Single authoritative `<meta name="theme-color">` in `app.html` syncs `#f7f3ec ↔ #14110f` live across PWA titlebars.
- **4-tier adaptive navigation shell (`AppNav.svelte` + `+layout.svelte`):**
  - **Tier 1 — Portrait phone & narrow cover (`<600px`, height `>500px`):** Opaque docked bottom tab bar (`nav.fp-mobile-nav`, `--fp-nav: var(--fp-paper)`) with 5 tabs (`Learn`, `Review`, `Practice`, `Progress`, `Settings`), auto-hidden when `html.fp-keyboard-open` is active so soft keyboards never push navigation over form inputs; active study CTAs dock in a sticky bottom thumb-zone footer (`.fp-study-actions`) and `<Modal>` dialogs morph into thumb-reachable bottom sheets.
  - **Tier 2 — Short landscape phone (`orientation: landscape` and `max-height: 500px`):** `nav.fp-mobile-nav` transforms into a slim `64px` vertical left icon rail (`--fp-rail-w`, absorbing `safe-area-inset-left`) with `44×44px` icon targets and `sr-only` labels, paired with `2×2` concise MCQ grids and a single-row scrollable `FrenchAccentBar`.
  - **Tier 3 — Medium rail (`600px–1023px`, height `>500px`):** Unfolded foldables (`717×882`), portrait tablets (`768×1024`), split-screen windows, and compact Tauri desktop windows (`760×560`) use an **`80px` (`5rem`) labeled left Navigation Rail** (`rail-brand` emblem + 5 stacked `icon + single-line label` tabs), eliminating both `760px` bottom-bar drops and `768–920px` Indic top-bar crowding.
  - **Tier 4 — Landscape tablet, laptop, desktop & ultrawide (`>=1024px`, height `>500px`):** Sticky `64px` editorial top bar (`desktop-header` + fine-pointer `?` `ShortcutHelpPopover`) over a progressive centered canvas (`1040px` desktop → `1240px` wide → `1380px` QHD/4K ultrawide at `>=1600px`), with 2-column `/practice` bento (`horizontal-viewport-segments: 2` hinge-aware), 3-column `/lexicon` (`>=1280px`) + sticky desktop toolbar, sticky left `/settings` TOC rail, and 2-column split Writing/Speaking desk in `MockExamRunner`.
- **Orientation & safe-area contract:** PWA manifest unlocks `orientation: 'any'`; Capacitor iOS uses `contentInset: 'never'` so CSS `env(safe-area-inset-top/right/bottom/left)` is the single source of truth; `overflow-x: clip` on `html` & `body`; `viewport.svelte.ts` (`screen.orientation`, `visualViewport`, `devicePixelRatio`, `horizontal-viewport-segments: 2`) drives live popover clamping, keyboard input scrolling, `fp-keyboard-open`, and SVG route re-measurement on rotate.
- **Icons & Medallions:** Hand-drawn 24×24 inline SVG registry (`icons.ts`, zero pictographic emoji in UI strings, guarded by `localeCoverage.spec.ts`) plus 64×64 SVG editorial medallions (`CharacterMira`, `CharacterLeo`, `CharacterCoco`) and a static sunlit linen `JourneySky` wash.
