# FrenchPath — Launch Checklist

Use before promoting a production deploy on Vercel (root directory: `frenchpath/`, output: `build/`).

## Automated (CI)

Ticked rows here and under Security & privacy are verified on the GA release candidate
(all automated gates, security headers, blocking full-tree SCA audit, 0 duplicate precache
warnings, blocking 58-unit proofread, studio audio pack integrity with 0 `/audio/*` SW precache
leaks, and deferred SW precache budget). Run them again if `main` moves before a public announcement.

- [x] `npm run check` — types clean
- [x] `npm run lint` — formatting + ESLint
- [x] `npm run security:pins` + `npm run security:audit` — SHA-pinned workflows + blocking full-tree SCA audit
- [x] `npm run test:unit -- --run` — unit tests green (current count: [SPEC §5](./spec/SPEC.md#5-architecture-overview); detail in [testing.md](./testing.md))
- [x] `npm run content:validate` — all 58 packs, 4 mock exams, and 12 placement anchors valid
- [x] `npm run content:proofread` — all 58 units and 4 DELF/DALF mock exams proofread clean (0 flags, blocking CI; [content-curation.md](./content-curation.md))
- [x] `npm run vercel-build` — static build + pinned Vosk/audio pack fetch + `verify:dist` clean (deferred precache under budget, 0 `/audio/*` SW precache leaks)
- [x] `npm run test:e2e` — Playwright journeys green (current count: [SPEC §5](./spec/SPEC.md#5-architecture-overview)) (backup round-trip, iOS 3-day nudge & Web Share export, sync round-trip, Mistake Inbox, studio offline audio packs, Persuade onboarding, progression, checkpoint, speaking/shadowing, CSP on 10 routes)

Key automated regressions (detail in [testing.md](./testing.md)):

- Backup: tampered checksum / malformed JSON never wipe existing data
- XP: replaying a perfect lesson awards no new goal XP
- Unit lock: direct URL to locked unit shows blocked screen
- Headers: `headers.spec.ts` asserts `vercel.json` + `static/_headers`

## Manual — PWA & offline

- [x] Lighthouse audit run locally on production preview (`v1.0.0-beta.2`): Desktop **100 / 100 / 100 / 100** (Perf / A11y / Best Practices / SEO); Mobile **81 / 100 / 100 / 100** on uncompressed local preview (LCP `3.7s`, `-255 KiB` precache)
- [ ] Install on Chrome Android — add to home screen works
- [ ] Airplane mode: complete a lesson + SRS review after prior online visit
- [ ] Studio offline French audio: download A1 pack in Settings, switch to airplane mode, play listening, dictation, and shadowing clips
- [ ] Backup export → import round-trip on a real device (corrupt file rejected; preview modal shown before replace)
- [ ] iOS Safari browser tab: verify 3-day backup nudge + Add-to-Home-Screen hint + Web Share export to iCloud/Files

## Manual — UX & i18n

- [ ] Hindi UI toggle in Settings renders Devanagari correctly
- [ ] Hinglish UI smoke test on home + lesson
- [ ] Native-speaker proofread of the ten drafted interface languages (bn, ta, te, kn, mr, gu, pa, ml, or, as) and of the ml/or/as lesson glosses — labelled "(beta)" until done ([i18n-pending.md](./i18n-pending.md))
- [ ] Phone font QA for every Indic script, including Malayalam, Odia and Assamese (home, lesson, review, settings)
- [x] Message splitting active (`outputStructure: 'message-modules'` compiles 671 per-key modules; Home preloads ~127 KiB Brotli / ~146 KiB gzip total JS; see [i18n-pending.md](./i18n-pending.md))
- [ ] Streak + freeze badges visible on home
- [ ] Progress page: 7-day XP chart, longest streak, skill bars after a lesson
- [ ] Beta disclaimer visible on first-run onboarding
- [ ] Beta pill renders on every level's city in the voyage map (desktop + mobile widths)
- [ ] Record-and-compare works (microphone permission granted)

## Security & privacy

- [x] No runtime analytics or third-party trackers
- [x] Blocking full-tree SCA audit (`npm run security:audit`) active in CI and weekly security audit workflow
- [x] GitHub `main` branch protection ruleset active (blocks force-push/deletion, requires PR + `verify` and `secrets` checks)
- [x] CSP: no console violations on `/`, `/learn/a1-unit-01`, `/review`, `/progress`, `/settings`, `/exam/delf-a2`, `/exam/delf-b1`, `/exam/delf-b2`, `/exam/dalf-c1` (E2E covers this)
- [x] `vercel.json` / `static/_headers`: `microphone=(self)` for pronunciation and immutable caching on `/audio/*`

## Deploy

Live since 2026-11-30 (soft launch): <https://frenchpath.vercel.app>. Production deploys from `main`
on Vercel; the unticked Manual rows above gate the public announcement.

- [x] Vercel project linked with `frenchpath` as root (project `frenchpath`; production deploys from `main`, a preview per PR behind Vercel login)
- [x] Vercel build command is `npm run vercel-build`, set in `frenchpath/vercel.json` with the output directory (fetches the pinned Vosk model and pinned studio French audio pack before `vite build`; plain `npm run build` is asset-free)
- [x] Permanent launch origin confirmed: `https://frenchpath.vercel.app` (no custom-domain cutover planned before GA; learner IndexedDB remains pinned to this origin)
- [ ] Set `VITE_PUBLIC_FEEDBACK_FORM_URL` in Vercel Project Settings (Production + Preview) to a Tally or Google Form URL so non-GitHub learners see the 1-tap feedback link in Settings -> About
- [x] `robots.txt` allows crawling and links `sitemap.xml`
- [x] OG & Twitter meta tags + `1200×630` `static/og-card.png` + `canonical` present (see `+layout.svelte`)

## Desktop (.exe) & Android (.apk) packaging

- [ ] Windows: `npm run build:desktop` — NSIS installer at `src-tauri/target/release/bundle/nsis/`
- [ ] Windows: install + launch the generated `.exe` on a clean machine, confirm offline operation
- [ ] Android: install Android Studio / the Android SDK, then follow `docs/android-init.md` to run `cap add android`
- [ ] Android: generate a release keystore once — `keytool -genkeypair -v -keystore frenchpath-release.keystore -alias frenchpath -keyalg RSA -keysize 2048 -validity 10000` (human step — store the keystore and passwords outside the repo)
- [ ] Android: apply the signing config from `docs/android-init.md` to `android/app/build.gradle`
- [ ] Android: set `FRENCHPATH_KEYSTORE_PATH`, `FRENCHPATH_KEYSTORE_PASSWORD`, `FRENCHPATH_KEY_ALIAS`, `FRENCHPATH_KEY_PASSWORD` env vars, then `npm run build:apk` (or `./gradlew assembleRelease` from `android/` on macOS/Linux)
- [ ] Android: sideload the signed `.apk` on a real device, confirm offline operation and that the icon/splash render correctly
- [ ] Both `build:desktop` and `build:apk` (via `build:cap`) now run `npm run verify:dist` at the end — it fails the build if the bundled Vosk model, studio French audio pack, `version.json`, or a clean (model- and audio-free) service worker precache is missing
- [ ] Installer size expectations, now that both the ~42 MB Vosk model and ~49 MB studio French audio pack (both voices) are bundled offline: `.exe` (NSIS) and `.apk` roughly **~105–140 MB** total (app shell + assets ~15–20 MB + Vosk model + studio audio pack). Verify actual sizes are in this range before publishing — a much smaller file likely means one of the offline packs didn't get bundled
- [ ] Publish SHA-256 checksums alongside each release artifact, e.g. `sha256sum FrenchPath-setup.exe frenchpath.apk` — include the output in the release notes so users can verify their download

## Post-launch

- [ ] Community call for native French proof-read (all 58 A1–C1 units and 4 mock exams are curated with 0 automated proofread flags; reviewer packets exported via `npm run content:export-review` in `frenchpath/review-packets/` and human sign-off tracked in `docs/proofread-signoff.json`)
- [ ] Manual first-customer outreach using [docs/growth/first-customers-cohort-1.md](./growth/first-customers-cohort-1.md) (human-sent replies only)
- [ ] Track feedback without cloud analytics (`VITE_PUBLIC_FEEDBACK_FORM_URL`, GitHub issues, 1-tap non-PII diagnostic reports)
- [ ] See [ml-roadmap.md](./ml-roadmap.md) for V1 ML features and post-GA `vosk-browser` -> `onnxruntime-web` CSP milestone
