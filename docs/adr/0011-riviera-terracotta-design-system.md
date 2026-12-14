# ADR-11: "Riviera & Terracotta" design system

**Status:** Accepted — supersedes ADR-8 "L'Indigo Express" design system (owner-approved during redesign interview and plan review)
**Date:** 2026-12-14
**Deciders:** Product owner

## Context

After shipping the L'Indigo Express UI and Wave 2 UX/accessibility hardening, the owner opted to evolve FrenchPath's visual identity away from deep indigo, Jaipur pink, bubbly 24px card radii, a fixed 256px SaaS left sidebar, CSS-div cartoon mascots, and floating sky clouds/paper-plane motion toward a calmer, more architectural **Warm Mediterranean Studio** aesthetic ("Riviera & Terracotta").

Forces preserved verbatim from ADR-8 and `SPEC.md` §3:
- **Strict CSP** (`default-src 'self'`) — self-hosted `@fontsource-variable/*` fonts and inline SVG icons/medallions only.
- **Offline-first precache budget** — swap font packages cleanly rather than bundling duplicate variable font families.
- **WCAG 2.1 AA+ in both themes** — every text/surface pair mathematically verified and enforced by `src/lib/theme/contrast.spec.ts` (all pairs clear ≥ 5.4:1, most ≥ 7:1 AAA).
- **13-locale Indic script safety** — preserved `html[lang=...]` script fallbacks, taller line-heights, and zero letter-spacing on Indic captions.

## Decision

1. **Riviera & Terracotta palette (`tokens.css`):** Sun-baked linen canvas (`#f7f3ec`), crisp stoneware paper (`#fdfbf7`), deep espresso ink (`#1f1916`), rich verdigris teal primary actions (`#0d635c` light / `#42c2b5` dark), sunlit terracotta progress/XP (`#c86432` fill / `#93431c` light text / `#e58e58` dark), Mediterranean olive confirmations (`#5b8552` / `#3d6336`), coastal blue info (`#2b608e` / `#214e75`), and a warm charcoal-espresso dark theme (`#14110f` canvas / `#1d1916` surface / `#f4efe6` bone ink). Existing semantic token names stay wired as stable aliases so Tailwind utilities and downstream components require no parallel layer.
2. **Literary editorial typography:** Self-hosted `@fontsource-variable/newsreader` (editorial serif for display headlines and French quotes) + `@fontsource-variable/plus-jakarta-sans` (warm geometric humanist UI sans) + `@fontsource/dm-mono` (tabular figures) + `@fontsource/tiro-devanagari-hindi`. Fraunces and Manrope are uninstalled to keep the PWA precache lean; license credits updated in `AboutSection.svelte`.
3. **Architectural stoneware geometry:** Tighten cards from `24px` to `16px` (`--fp-r-xl`), buttons/icon-buttons/grade-buttons from pill to `12px` (`--fp-r-md`), reserving `999px` pills exclusively for small chips, badges, progress tracks, and quick-jump pills. Shift elevation to hairline-first 1px borders with subtle warm espresso ambient depth.
4. **Editorial top navigation shell (`+layout.svelte`):** Replace the 256px desktop left `<aside>` with a sticky 64px top editorial header (`data-testid="desktop-header"`) above a centered `1040px` editorial canvas; retain the opaque docked bottom tab bar (`nav.fp-mobile-nav`) below `1024px` with live Review due badges in both shells.
5. **Bespoke minimal SVG medallions & sunlit linen wash:** Replace CSS-div cartoon characters (`CharacterMira`, `CharacterLeo`, `CharacterCoco`) with hand-crafted 64×64 inline SVG stoneware medallions (keeping `size`, `animate`, and `level` props), retire floating clouds/plane in `JourneySky.svelte` for a static sunlit linen sun-wash with a subtle meridian hairline, and restyle `VoyageMap.svelte` with a Riviera cartographic grid and warm stoneware `DailyRitual` gradients.
6. **Brand mark alignment:** Update `static/icon.svg`, `src/lib/assets/favicon.svg`, `vite.config.ts` manifest colors, and `src/lib/theme/apply.ts` dynamic `theme-color` meta values to warm espresso (`#1f1916` / `#14110f`), linen (`#f7f3ec`), terracotta (`#c86432`), and verdigris (`#42c2b5`).

## Consequences

- Every screen adopts the Riviera & Terracotta aesthetic uniformly from one token contract without schema, FSRS, or route regressions.
- Desktop study and progress views gain horizontal clarity under the 64px sticky top bar while active lessons remain focused inside `max-w-2xl`.
- Font precache size remains comparable because Fraunces/Manrope are removed in the same change.
