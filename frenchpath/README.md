# FrenchPath

An **offline-first, no-account** Progressive Web App that teaches French (CEFR **A1 → C1**)
to **Indian learners**, using Hindi/English contrastive pedagogy and **FSRS-6** spaced
repetition. All progress lives on-device in IndexedDB — there is no backend and no sign-up.

> **Status: open web beta (A1–C1 shipped, 58 units).** A learner can work through a gated path of **58 units (12 A1, 12 A2, 12 B1, 12 B2, 10 C1)**, practise with **12 exercise types** (including on-device Vosk speaking + shadowing + writing rubrics), build a **streak** toward a daily goal, review with **FSRS-6 spaced repetition**, sit **DELF A2/B1/B2 & DALF C1 mock exams**, switch the UI across **13 locales** (English, Hindi, Hinglish + 10 drafted Indic beta locales), export encrypted E2EE sync or JSON backups, and do it all **offline with no account** — installable with Riviera & Terracotta maskable icons. _Note: content packs carry the beta badge until native-speaker proofread._

## Tech stack

| Concern            | Choice                                                                                                                                  |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Framework          | SvelteKit (Svelte 5, runes) + TypeScript                                                                                                |
| Build / PWA        | Vite + `@vite-pwa/sveltekit` (Workbox `generateSW`)                                                                                     |
| Output             | `@sveltejs/adapter-static` (prerendered shell + SPA fallback)                                                                           |
| On-device storage  | IndexedDB via `idb`                                                                                                                     |
| Spaced repetition  | `ts-fsrs` (FSRS-6)                                                                                                                      |
| Content validation | `zod` (single source of truth)                                                                                                          |
| Styling            | Tailwind CSS v4                                                                                                                         |
| i18n               | `@inlang/paraglide-js` (13 locales)                                                                                                     |
| Tests              | Vitest + Playwright E2E — see [docs/spec/SPEC.md](../docs/spec/SPEC.md#5-architecture-overview) & [docs/testing.md](../docs/testing.md) |

## Getting started

```bash
npm install
npm run dev          # http://localhost:5173
```

### Scripts

```bash
npm run build        # static build into ./build (prerender + service worker)
npm run preview      # serve the production build on :4173
npm run check        # svelte-check (types)
npm run lint         # prettier --check + eslint
npm run format       # prettier --write
npm run test:unit    # vitest — pure domain + fake-indexeddb unit specs
npm run test:e2e     # playwright — full E2E journeys (build + preview on :4173)
npm run test         # unit --run && e2e (full CI gate)
```

Full test inventory, user workflows, and security matrix: **[docs/testing.md](../docs/testing.md)**.

## Architecture

- **No runtime server.** The app is prerendered at build time and served as static files.
  The dynamic lesson route (`/learn/[unitId]`) is client-rendered and reached offline via the
  service worker's `navigateFallback`.
- **All state is on-device** in a single versioned IndexedDB database (`frenchpath`), accessed
  through thin repositories in `src/lib/db`. Pure business logic (grading, FSRS scheduling,
  lesson completion) is separated from Svelte components so it is unit-tested in Node.
- **Content is data.** Lesson units are JSON validated by a `zod` schema
  (`src/lib/content/schema.ts`); `src/lib/content/content.spec.ts` acts as a CI gate that
  rejects malformed content. Units are code-split and precached for offline use.
- **No in-app AI.** The runtime is fully deterministic. AI is used only at build time (later
  phases) to draft content, which humans then curate.

### Layout

```
src/lib/db/         IndexedDB schema + repositories
src/lib/content/    zod schema + lazy unit loader
src/lib/srs/        FSRS wrapper, review queue, review recording
src/lib/lesson/     grading engine, completion, exercise components
src/lib/pwa/        persistence request + JSON backup export/import
src/content/        manifest.json + packs/<level>/*.json (lessons)
src/routes/         home (path map), learn/[unitId], review, progress, settings
e2e/                Playwright E2E (app, backup, progression, settings, review, a11y)
src/lib/security/   header regression specs (vercel.json + _headers)
```

## Content pipeline

Lessons are JSON validated by the `zod` schema. To author at scale:

```bash
ANTHROPIC_API_KEY=sk-ant-... npm run content:generate        # draft all syllabus units
ANTHROPIC_API_KEY=sk-ant-... npm run content:generate a2-unit-03  # one unit
# curate drafts in src/content/drafts/, move into src/content/packs/<level>/, then:
npm run content:validate           # validates packs + regenerates the manifest
npm run content:proofread:launch   # A1/A2 French QA — CI launch gate
npm run content:proofread          # all 58 units; B1+ may flag until curated
```

B1–C1 packs ship as **beta templates** (structurally valid, pedagogically generic). See
[docs/content-curation.md](../docs/content-curation.md) for the curation workflow.

## Deploy (Vercel)

- **Root directory:** `frenchpath/`
- **Build command:** `npm run build`
- **Output directory:** `build/`
- Security headers: `vercel.json` and `static/_headers` (Netlify/Cloudflare)
- See [docs/launch-checklist.md](../docs/launch-checklist.md) before promoting to production.

The A1–A2 syllabus (`scripts/syllabus.ts`) defines 24 unit briefs; all **24 units** are authored, validated, and shipped in `src/content/packs/`.

## Roadmap

- **Done (A1–C1 open beta):** PWA + offline + data layer; FSRS-6 review + on-device weight optimizer; 12 exercise types (incl. Vosk ASR speaking, shadowing, writing rubrics); retention loop (streaks, daily goal, Passport Stamps, checkpoints, milestones); 3-step onboarding; E2EE merge sync & JSON backup; **58 units across A1–C1**; DELF A2/B1/B2 + DALF C1 mock exams; **13 UI locales** (Paraglide); **Riviera & Terracotta** design system (ADR-11).
- **Next:** native-speaker proofread of A1–A2 (24 units), then B1–C1 curation batches.

## Testing

- Authoritative unit and E2E counts live in **[docs/spec/SPEC.md](../docs/spec/SPEC.md)** §5.
- Backup import uses **validate-before-destroy**: size cap (50 MB) → parse → checksum → Zod → only then atomic single-transaction `clear()` + write.
- Settings import shows a **preview modal** (export date, lesson/card counts) and saves a safety copy before replacing on-device data.

See **[docs/testing.md](../docs/testing.md)** for step-by-step user workflows, `data-testid` contract, and how to add tests.

## Notes / known follow-ups

- **App icon:** maskable PNGs (64/192/512 + apple-touch + favicon.ico) are generated from `static/icon.svg`
  via `@vite-pwa/assets-generator` (`pwa-assets.config.ts`); regenerate with `npx pwa-assets-generator`.
- **UI i18n:** Paraglide, 13 locales (`src/lib/i18n/languages.ts`). English, Hindi and Hinglish are complete;
  bn/ta/te/kn/mr/gu/pa/ml/or/as are machine-drafted and labelled "(beta)" in the pickers until a native
  speaker proofreads them (`src/lib/i18n/localeCoverage.spec.ts`, status in `docs/i18n-pending.md`).
- **OneDrive + builds:** if `npm run build` fails on Windows with `EPERM` on `./build`, it's
  OneDrive locking the folder mid-sync — delete `build/` and retry (or pause OneDrive sync).
- **Service worker** runs only in production (`build`/`preview`), not in `vite dev`.
- **Journey atlas UI:** lightweight SVG Riviera Atlas in `VoyageMap.svelte` (ADR-11); WebGL ribbon deferred — see [docs/ml-roadmap.md](../docs/ml-roadmap.md#deferred-ui-post-launch).
