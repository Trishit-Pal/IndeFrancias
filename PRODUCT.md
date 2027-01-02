# Product

## Positioning Brief

- **Outcome promised:** Go from zero French to structured DELF A2–B2 / DALF C1 exam readiness through a calm 10–20 minute daily loop (lessons, FSRS-6 review, Mistake Inbox, studio offline French audio, and 4-section timed mock exams), with all 58 units and 4 mock exams transparently labelled `(beta)` until human native-speaker proofread sign-off.
- **Who uses it:** Self-studying learners — starting with Indian college students, Canada Express Entry PR candidates (TEF/TCF/DELF), hospitality professionals, and privacy-first learners — studying on phones they already own with patchy or zero connectivity.
- **Workaround it replaces:** Stitching together ad-heavy gamified apps (Duolingo hearts/streaks/paywalls), manual Anki decks without structured grammar/audio, and scattered PDF mock papers.
- **Why they need it now:** Preparing for an upcoming DELF/DALF/TEF exam, moving off gamified apps after hitting a comprehension or paywall ceiling, or needing offline commute study with zero account or telemetry.
- **Disqualifiers (not for):** Learners wanting live human 1-on-1 speaking tutors, AI conversational chatbots, cloud-synced multi-device accounts, or professionally proofread non-beta certification guarantees without an accredited teacher.

## Users

Indian learners going from zero French to a DELF/DALF pass, on phones they already own
(often low-end Android), fully offline, no account. Four equal personas (SPEC §2):
Aanya (19, college, study-abroad), Rohan (27, DELF B1/B2 for Canada PR points),
Meera (34, hospitality, workplace French), and the privacy-conscious learner who
refuses to be tracked. Context of use: a daily 10–20 minute retention ritual
(lesson + SRS review + streak), frequently on commutes with unreliable connectivity.

## Product Purpose

FrenchPath is an offline-first learning product whose heart is the daily retention
loop (daily goal + streak + FSRS-6 review); DELF/DALF mock exams are milestones that
prove progress. Success = learners return daily and pass a real credential — without
the product ever owning their data. The decision rule for every conflict: favour
whatever strengthens the daily loop AND the free/offline/private promise.

## Brand Personality

Warm, honest, journey-like. The **Riviera & Terracotta** design system (ADR-11; Mumbai→Paris atlas, stoneware medallions for Mira/Léo/Coco) gives a calm warm-Mediterranean studio feel: Newsreader display type, Plus Jakarta Sans UI type, sun-baked linen and warm espresso-ink surfaces, verdigris primary actions, terracotta/ochre progress accents, and hairline-first elevation. Voice is encouraging but never manipulative — celebration without guilt.

## Anti-references

- Duolingo-style coercion: guilt notifications, fake urgency, streak-shaming, dark
  patterns (banned by SPEC invariant 6).
- Tracker-ridden freemium apps: no analytics, no account walls, no paywalled hearts.
- Generic SaaS gradient/glassmorphism aesthetics — the product world is paper, ink,
  and postage, not glass and neon.

## Design Principles

1. **The daily loop wins ties** — any surface that competes with the lesson/review
   ritual loses.
2. **Private by construction, visible to the user** — privacy is a feature users can
   see (sovereignty panel, local-data notices), not a policy page.
3. **Earned familiarity, journal flavour** — standard product affordances (forms,
   buttons, settings) with Riviera & Terracotta stoneware materials; Newsreader display serif
   for moments, Plus Jakarta Sans for tasks.
4. **Non-coercive motivation** — celebrate progress, never punish absence.
5. **Low-end first** — budget Android phones are the primary hardware; performance
   and offline behaviour are design constraints, not optimizations.

## Accessibility & Inclusion

Keyboard operable throughout, `aria-live` for dynamic feedback, `prefers-reduced-motion`
honoured on every animation, touch targets ≥44px (SPEC invariant 6). 13 UI locales
including Hindi (Devanagari via Tiro Devanagari Hindi) and Hinglish (ten Indic drafts labelled beta); French content is
glossed through the learner's own language. Target WCAG 2.1 AA contrast.
