# Interface translations — status

13 interface languages, listed once in `frenchpath/src/lib/i18n/languages.ts`.

| Language   | Code       | Interface state         | Glosses               |
| ---------- | ---------- | ----------------------- | --------------------- |
| English    | `en`       | complete                | complete              |
| Hindi      | `hi`       | complete                | complete              |
| Hinglish   | `hinglish` | complete                | Hindi (shared)        |
| Bengali    | `bn`       | draft, not proofread    | authentic native script (pending proofread) |
| Tamil      | `ta`       | draft, not proofread    | authentic native script (pending proofread) |
| Telugu     | `te`       | draft, not proofread    | authentic native script (pending proofread) |
| Kannada    | `kn`       | draft, not proofread    | authentic native script (pending proofread) |
| Marathi    | `mr`       | draft, not proofread    | authentic native script (pending proofread) |
| Gujarati   | `gu`       | draft, not proofread    | authentic native script (pending proofread) |
| Punjabi    | `pa`       | draft, not proofread    | authentic native script (pending proofread) |
| Malayalam  | `ml`       | draft, not proofread    | authentic native script (pending proofread) |
| Odia       | `or`       | draft, not proofread    | authentic native script (pending proofread) |
| Assamese   | `as`       | draft, not proofread    | authentic native script (pending proofread) |

Glosses: all 58 A1–C1 units (748 cards) now ship with authentic native-script glosses across all 12 native languages (passing blocking `npm run content:proofread` with 0 flags). Human native-speaker sign-off is tracked per CEFR level, mock exam, and UI locale in `docs/proofread-signoff.json` (`SPEC.md` §3 Invariant 5).

## Adding a key

Add it to `messages/en.json` and write real text in all 13 files in the same commit. `src/lib/i18n/localeCoverage.spec.ts` fails if a key is missing, a placeholder differs, or a drafted locale has text outside its own script. No placeholder lists.

## Adding a language

One entry in `src/lib/i18n/languages.ts`, the locale in `project.inlang/settings.json`, a `messages/<code>.json`, and a font rule in `src/lib/theme/tokens.css`. `languages.spec.ts` checks the four agree.

## Proofreading

"Beta" means a draft translation not yet proofread by a native speaker. The per-locale review notes are kept for Stage 3.

## Bundle size notes

Paraglide 3 (`outputStructure: 'message-modules'` in `frenchpath/vite.config.ts`) splits compiled messages into per-key modules so each route only loads the message keys it imports (`~127 KiB` Brotli / `~146 KiB` gzip total preloaded JS on Home). Per-locale runtime loading remains a post-beta optimization if total UI strings grow substantially.
