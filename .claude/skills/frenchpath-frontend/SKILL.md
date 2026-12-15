---
name: frenchpath-frontend
description: >-
  FrenchPath UI work — Svelte 5 routes, exercise components, Paraglide i18n,
  Tailwind, onboarding, accessibility. Use when editing frenchpath/src/routes,
  frenchpath/src/lib/components, frenchpath/src/lib/lesson/exercises, or messages/*.json.
---

# FrenchPath Frontend

Offline-first French-learning PWA for Indian learners. All UI lives under `frenchpath/`.

## Stack

- SvelteKit 2 + **Svelte 5 runes** (`$state`, `$derived`, `$props`, `$bindable`)
- Tailwind CSS v4 (`src/routes/layout.css`)
- Paraglide i18n: 13 locales (`en`, `hi`, `hinglish`, `bn`, `ta`, `te`, `kn`, `mr`, `gu`, `pa`, `ml`, `or`, `as`; list in `src/lib/i18n/languages.ts`) — import via `$lib/paraglide/messages`
- Static prerender + client SPA fallback

## Conventions

- **Responsive:** mobile-first 3-tier shell (`AppNav.svelte`): opaque bottom nav on portrait phones (`<768px`), slim `64px` vertical left rail on short landscape phones (`orientation: landscape` & `max-height: 500px`), and sticky 64px editorial top header from tablets (`>=768px`, height `>500px`) through desktop/ultrawide. Main canvas scales progressively (`896px` → `1040px` → `1240px`) with 4-edge `env(safe-area-inset-*)` gutters and `max-w-2xl` focused study stages (`max-w-4xl` for side-by-side Reading). Orientation is unlocked (`orientation: 'any'`); use `$lib/platform/viewport.svelte.ts` for runtime orientation/keyboard reactions.
- **Theme:** Riviera & Terracotta semantic tokens in `src/lib/theme/tokens.css` (`bg-background`, `bg-card`, `text-foreground`, `text-primary`, etc.) and `layout.css` (16px stoneware cards, 12px buttons, unified `2px solid var(--fp-ink)` focus rings). Apply via `src/lib/theme/apply.ts` — settings `theme`: `system` | `light` | `dark`. Dark mode is **warm Charcoal-Espresso** (`#14110f` canvas / `#1d1916` surface). Never hardcode `bg-white`/`text-slate-900` or use raw fills (`--fp-terracotta`, `--fp-sage`) as body text.
- Imports: `$lib/...`, `$app/paths` `resolve()` for internal links
- Add `data-testid` on interactive elements targeted by Playwright — see `docs/testing.md` §3.1
- Exercise components live in `src/lib/lesson/exercises/`; orchestrated by `Exercise.svelte`
- Never add runtime API calls — app is fully offline

## i18n

When adding user-visible strings:

1. Add the key to `messages/en.json` and write real text in all 13 `messages/*.json` in the same commit (`src/lib/i18n/localeCoverage.spec.ts` enforces it; status in `docs/i18n-pending.md`)
2. Use `m.key_name()` in components
3. Run dev/build so Paraglide regenerates

## Accessibility

- Touch targets ≥ 44px on buttons
- Dialogs use `$lib/components/Modal.svelte` (native `<dialog>`: focus trap, Escape, focus restore) — never a hand-rolled `role="dialog"` overlay
- Icons come from `Icon.svelte` / `icons.ts` — no emoji standing in for an icon
- Text on fills uses the `*-text` tokens (`--fp-jaipur-text`, `--fp-saffron-text`, `--fp-sage-text`, `--fp-seine-text`); `contrast.spec.ts` guards the pairs and `e2e/accessibility.e2e.ts` runs axe WCAG A/AA on every core route in both Playwright projects
- `aria-label` on icon-only controls
- `role="status"` + `aria-live="polite"` on exercise feedback
- Respect `reduceMotion` from settings for transitions
- Test keyboard: Tab through MCQ options, Enter to submit

## Verification

From `frenchpath/`:

```bash
npm run check
npm run lint
npm run test:e2e   # if routes/exercises/settings changed (desktop + mobile projects; PORT=4174 if 4173 is busy)
```

E2E files: `e2e/app.e2e.ts`, `backup.e2e.ts`, `progression.e2e.ts`, `settings.e2e.ts`, `review.e2e.ts`, `accessibility.e2e.ts`. Helpers: `e2e/helpers.ts`.

Accessibility E2E: keyboard MCQ + review grade focus (`accessibility.e2e.ts`).

## Key files

| Area | Path |
|------|------|
| Home / path map | `src/routes/+page.svelte` |
| Lesson player | `src/routes/learn/[unitId]/+page.svelte` |
| Review | `src/routes/review/+page.svelte` |
| Progress | `src/routes/progress/+page.svelte` |
| Settings | `src/routes/settings/+page.svelte` (backup preview, `data-testid` contract) |
| Onboarding | `src/lib/components/Onboarding.svelte` |
| Theme apply | `src/lib/theme/apply.ts` |
| Design tokens | `src/routes/layout.css` |
