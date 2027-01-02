# Cohort 1 — Potential customers based on public posts

Date compiled: 2027-01-02
Positioning source: [PRODUCT.md](../../PRODUCT.md) (`## Positioning Brief`)
Execution rule: **A human reviews and sends every reply manually.** Nothing in this document has been sent, posted, or messaged automatically.

## Five-line qualification brief

- **Outcome promised:** Structured A1–C1 French learning with a calm daily loop (lessons, FSRS-6 review, Mistake Inbox, offline studio French audio, and 4-section DELF/DALF mock exams), transparently marked `(beta)` pending human native-speaker proofread sign-off.
- **Who uses it:** Self-studying French learners — especially Indian learners (13 UI languages, Hindi/Hinglish/Indic gloss bridges), Canada Express Entry PR candidates, and privacy-first learners on phones they already own.
- **Workaround it replaces:** Ad- and heart-gated gamified apps (Duolingo), DNS ad-blockers or fake classroom setups to dodge ads/energy, and stitching together separate Anki decks + PDF mock papers.
- **Why they need it now:** Quitting or hitting a comprehension ceiling on Duolingo, preparing for DELF/TEF/TCF exams, or needing reliable offline French study without an account or tracking.
- **Disqualifiers:** Anyone asking for live 1-on-1 human tutors, real-time AI chat partners, cloud multi-device account sync, or non-beta accredited certification guarantees.

## Shortlist: Potential customers based on public posts

Every row below was read directly from its original public post via official public APIs (Hacker News Algolia API, Lemmy public API). Posts showing personal distress or private/gated threads were excluded. Freshness is ranked within each strength tier; older posts are dated explicitly.

| Name as shown | Source URL | Post date | Signal (paraphrase) | Strength | Observed vs inferred | Channel |
| --- | --- | --- | --- | --- | --- | --- |
| twinnie | https://feddit.uk/post/46328732 | 2026-03-23 | Previously lived in a French-speaking country and reached serviceable French; now losing it and explicitly asks for the best alternative to Duolingo because they hate its gamification. | Explicit ask | Observed: returning French learner asking for a non-gamified Duolingo alternative. Inferred: 2-minute CEFR placement + FSRS-6 review + Mistake Inbox fit their refresher workflow. | Lemmy (`c/languagelearningjerk`) |
| ComradePedro | https://lemmy.ml/post/40805169 | 2025-12-25 | Likes structured bite-sized language practice but calls Duolingo a privacy nightmare with ad bloat; explicitly asks for a privacy-friendly, ad-free alternative. | Explicit ask | Observed: explicit ask for a privacy-first, ad-free Duolingo replacement. Inferred: French is only a fit if French is among the languages they study; verify before pitching hard. | Lemmy (`c/privacy`) |
| TheBat | https://lemmy.world/post/24942658 | 2025-01-31 | Learning French on Duolingo using a self-made Classroom workaround to avoid ads, hearts, and leaderboards; Duolingo rolled out ads and heart limits anyway, so they ask for alternatives. | Explicit ask | Observed: French learner actively dodging ads/hearts/leaderboards and asking for alternatives (uses Indian English "email id"). Inferred: high fit for no-account, zero-ad, offline French with Indic-language option. | Lemmy (`c/languagelearning`) |
| tyteen4a03 | https://lemmy.zip/post/51876697 | 2025-10-27 | Shares a DNS-blocking (AdGuard DNS) and phone-muting workaround to bypass Duolingo ads and energy limits on Android. | Pain described | Observed: Android learner engineering a DNS workaround to dodge ads and energy gates. Inferred: only relevant if they are studying French; ask first rather than assuming target language. | Lemmy (`c/duolingo`) |
| abhaynayar | https://news.ycombinator.com/item?id=45437000 | 2025-10-01 | Learning French on Duolingo and plans to quit because leagues and streak mechanics push "cheat-streaking" instead of real learning. | Pain described | Observed: active French learner quitting Duolingo over coercive streaks and leagues. Inferred: calm daily goal without leagues or guilt fits directly. | Hacker News |
| jphelan | https://news.ycombinator.com/item?id=44389205 | 2025-06-26 | Beginner French learner trying Duolingo, iTalki, Frantastique, and ChatGPT; values structured Anki-style retention and is frustrated by AI tools losing context. | Pain described | Observed: beginner French learner comparing structured tools and Anki. Inferred: deterministic lessons + FSRS-6 review + studio audio remove AI drift while staying free. | Hacker News |
| a_new_sad_me | https://lemmy.world/post/26848955 | 2025-03-14 | Stuck for months on a single French speaking exercise that fails speech recognition with no permanent way to bypass or self-assess it. | Pain described | Observed: French learner blocked by rigid speech grading on Duolingo. Inferred: on-device Vosk speech practice with explicit self-assess/skip and shadowing resolves this pain. | Lemmy (`c/duolingo`) |
| robertkoss | https://news.ycombinator.com/item?id=42364627 | 2024-12-09 | Used Duolingo for 400+ days for French; feels it gives an illusion of progress without building real reading or listening comprehension. *(Older post — ranked last.)* | Pain described | Observed: long-time French learner hitting a reading/listening comprehension ceiling on Duolingo. Inferred: DELF-aligned reading/listening exercises + studio audio + placement check directly address this gap. | Hacker News |

## Adjacent (kept apart — do not pitch as core waitlist)

These authors match the audience profile (Canada Express Entry French or FSRS-backed French study) without expressing an active tool gap. Keep separate from the outreach shortlist; only engage organically if a natural peer conversation opens.

| Name as shown | Source URL | Post date | Signal (paraphrase) | Strength | Observed vs inferred | Channel |
| --- | --- | --- | --- | --- | --- | --- |
| cvhc | https://news.ycombinator.com/item?id=49700343 | 2026-09-14 | Targeting Canada Express Entry PR from Vancouver and notes Express Entry heavily favors French speakers. | Adjacent | Observed: Canada PR applicant aware of French Express Entry points. Inferred: no explicit request for a French study tool yet. | Hacker News |
| deviation | https://news.ycombinator.com/item?id=47694066 | 2026-04-08 | Uses Anki with FSRS daily for French (reached B2 certification by July 2026). | Adjacent | Observed: experienced FSRS French learner already at B2. Inferred: better suited as a peer reviewer for B2/C1 content than a beginner learner. | Hacker News |

## Human-sent reply drafts (review before sending; under 90 words each)

Rules before sending any reply:
- Post publicly in the thread where replies are normal — never cold-DM from a public thread.
- Check community self-promotion rules first (`c/privacy`, `c/languagelearning`, Hacker News guidelines).
- Keep one manual suppression list; any "no thanks" or "remove me" stops all follow-ups immediately.

### 1. To `twinnie` (Lemmy `c/languagelearningjerk`, Day 2)

> If you already had conversational French, starting from A1 drills will feel slow — pairing a quick level check with spaced-repetition sentence review and RFI Savoirs listening usually brings it back faster.
>
> Full disclosure: I built FrenchPath (https://frenchpath.vercel.app), a free offline web app for A1–C1 French with a 2-minute placement test, FSRS-6 review, Mistake Inbox, and no leagues or streak guilt (content is labelled beta while native-speaker proofreading finishes).
>
> Would a quick placement test into B1/B2 review fit how you want to refresh? (Zero pressure if not.)

*(87 words)*

### 2. To `TheBat` (Lemmy `c/languagelearning`, Day 2)

> Moving off the Classroom workaround makes sense — once hearts and ads return, short Anki FSRS decks plus TV5Monde A1–B2 exercises are a solid free combo.
>
> Full disclosure: I built FrenchPath (https://frenchpath.vercel.app) for that gap — a free, no-account, offline-first French web app (A1–C1, offline studio audio, FSRS-6 review, optional Hindi/Hinglish/Indic bridges; units stay beta until native-speaker proofreading finishes).
>
> What level are you studying, and mostly on Android or desktop? (No worries if you already switched.)

*(82 words)*

### 3. To `ComradePedro` (Lemmy `c/privacy`, Day 2)

> For zero tracking on mobile, AnkiDroid with an open frequency deck or LibreLingo are the cleanest general-purpose options.
>
> If French happens to be one of the languages you're learning, full disclosure: I built FrenchPath (https://frenchpath.vercel.app) — a static offline-first web app with no accounts, no analytics, local IndexedDB storage, and downloadable French audio packs (all units marked beta pending native-speaker proofreading).
>
> Which language are you studying right now? If it's not French, ignore the link — AnkiDroid + FSRS is still my main recommendation.

*(84 words)*

### 4. To `abhaynayar` (Hacker News, Day 3–4)

> The cheat-streaking trap is real — once a single 60-second review keeps a streak alive, the app stops pushing recall. Switching to FSRS flashcards plus real reading/listening comprehension breaks that loop quickly.
>
> Full disclosure: I built FrenchPath (https://frenchpath.vercel.app) as a free, no-account offline French PWA with FSRS-6 scheduling, Mistake Inbox retries, offline studio audio, and timed DELF-style mocks — no leagues or guilt reminders (units are marked beta pending native proofreading).
>
> If you do quit Duolingo, what's the first skill you'd want to focus on next?

*(86 words)*

### 5. To `jphelan` (Hacker News, Day 3–4)

> Keeping manual control over recall cards while avoiding flaky AI chat memory is a smart instinct — pairing structured CEFR lessons with FSRS review usually beats open-ended chat for A1–A2 foundations.
>
> Full disclosure: I built FrenchPath (https://frenchpath.vercel.app) as a deterministic, zero-AI-at-runtime offline web app for A1–C1 French with FSRS-6 review, Mistake Inbox, and downloadable studio audio (currently marked beta while native-speaker proofreading completes).
>
> Since you already use Anki, what feels missing most when combining Anki with beginner French grammar?

*(79 words)*

### 6. To `a_new_sad_me` (Lemmy `c/duolingo`, Day 3–4)

> Getting stuck on one speech recognition check for months is frustrating — shadowing audio aloud at 0.8x and self-checking against the transcript usually trains pronunciation better than a strict pass/fail mic gate anyway.
>
> Full disclosure: I built FrenchPath (https://frenchpath.vercel.app), a free offline French web app that includes optional on-device speech practice, shadowing mode, and an explicit self-assess/skip option whenever you don't want mic grading (units are marked beta pending native proofreading).
>
> Did you ever find a way to clear that exercise, or did you switch tools?

*(86 words)*

## Demand verdict & positioning feedback

- **Verdict: Reachable demand exists, with one clear channel caveat.**
  - **What is clearly validated:** Real learners across Hacker News and Lemmy are actively leaving Duolingo over ads, hearts/energy limits, streak-cheating/leagues, privacy, rigid speech checks, and the comprehension plateau — and explicitly asking for free, non-gamified, privacy-respecting French alternatives.
  - **Channel caveat (manual browser follow-up needed):** The highest-density Indian DELF and Canada-PR French threads live on Reddit (`r/Indians_StudyAbroad`, `r/ImmigrationCanada`, `r/learnfrench`, `r/French`). Reddit blocks unauthenticated JSON endpoints (`HTTP 403`), and we do not bypass access controls or scrape behind walls. During Day 1–2 manual browsing in your own browser, check 3–5 fresh threads on `r/learnfrench` and `r/Indians_StudyAbroad` using the exact same qualification brief and honesty rules.
- **Repeating customer phrases to keep in `PRODUCT.md` and onboarding copy:**
  - *"cheat-streaking"* / *"hate all the gamification stuff"* / *"limited hearts and energy"*
  - *"feeling of actual learning without reading/listening comprehension"*
  - *"privacy nightmare"* / *"no account, no ads, works offline"*

## 7-day manual execution plan

| Day | Human action |
| --- | --- |
| 1 | Review this shortlist against [PRODUCT.md](../../PRODUCT.md). Optionally browse `r/learnfrench` and `r/Indians_StudyAbroad` manually in a logged-in browser to replace any stale row with a fresher Indian DELF / Canada-PR thread (keep total shortlist `<= 10`). |
| 2 | Review and manually post the top 3 public replies (`twinnie`, `TheBat`, `ComradePedro`) after verifying each community's rules. Log date and URL in a local note; start a single suppression list for opt-outs. |
| 3–4 | Answer any replies personally first (pause follow-ups on anyone who replied until read). Post the next 3 replies (`abhaynayar`, `jphelan`, `a_new_sad_me`). |
| 5 | Share the live URL (`https://frenchpath.vercel.app`) or walk through a specific flow (placement test, offline audio pack, Mistake Inbox) only with people who confirmed the pain. |
| 6 | Record exact learner objections, requested levels, and device issues verbatim (no paraphrasing away friction). |
| 7 | Decide: keep this positioning, adjust onboarding/copy, or prioritize the top learner-reported gap (plus fold any native-speaker reviewer volunteers into `docs/proofread-signoff.json`). |
