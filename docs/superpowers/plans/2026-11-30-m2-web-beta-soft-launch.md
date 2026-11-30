# M2 web beta — soft launch on Vercel

Design and record in one file: this was an operations change (no product code), approved by the owner
on 2026-11-30.

## Decision

- **Soft launch first.** Deploy to a free `vercel.app` address, check the live site, owner phone QA,
  share with a few testers; announce publicly later.
- **Deploy from GitHub** (Vercel project linked to the repo, root `frenchpath/`), as SPEC §8 M2
  requires: production on merge to `main`, a preview per PR. Rejected: deploying from a laptop with the
  Vercel CLI (no PR previews) and from GitHub Actions (stores a Vercel token, more to maintain).
- **Not yet:** custom domain, link-preview image, public announcement.
- **Must not happen:** inviting people widely before the address is final. IndexedDB is per origin,
  so moving domains means every learner exports a backup and imports it on the new address.

## What was done

1. Owner gave the Vercel GitHub app access to `Trishit-Pal/IndeFrancias`.
2. Vercel project `frenchpath` (team `trishitworks-projects`), root `frenchpath/`. Build settings come
   from `frenchpath/vercel.json`. The first deploy built `main` at `92ca6e6` straight to production in
   64 s; `verify-dist: OK`. Production address: <https://frenchpath.vercel.app>.
3. Vercel defaults kept: Node 26.x (CI runs 22; revisit if a build breaks) and Standard Protection
   (generated deploy URLs and PR previews need a Vercel login; the production address is public).

## Live checks (2026-11-30)

| Check | Result |
|---|---|
| Security headers (`vercel.json`) | All 7 present; `/_app/immutable/*` cached for one year |
| Deep link `/learn/a1-unit-01` | 200, SPA shell, lesson renders |
| `/version.json`, `/models/vosk-model-small-fr-0.22.zip` | 200; model 42,233,323 bytes |
| CSP violations / console errors on `/`, lesson, review, progress, settings, DELF A2, DALF C1 | 0 / 0 |
| Beta labels | Onboarding notice, Beta pill on every level of the map |
| Offline after one visit (service worker in control) | Home and the lesson deep link both load |

Desktop Chromium only. Phone checks are the owner's: [launch-checklist](../../launch-checklist.md),
"Manual" sections.
