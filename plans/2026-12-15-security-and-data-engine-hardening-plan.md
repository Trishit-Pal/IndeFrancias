# FrenchPath — Security, Client-Side & Data-Engine Hardening Plan

**Date:** 2026-12-15  
**Baseline:** `main` at `a4316de` (`v1.0.0-beta.2`, live at `https://frenchpath.vercel.app`)  
**Companion plan:** [2026-12-15-v1-0-0-ga-completeness-plan.md](./2026-12-15-v1-0-0-ga-completeness-plan.md)  
**Authoritative spec:** [SPEC.md](../docs/spec/SPEC.md) (§3 Invariants, §4 CAP-PWA / CAP-BACKUP / CAP-SYNC / CAP-SPEAK)  
**Related docs:** [data-sovereignty.md](../docs/data-sovereignty.md), [testing.md](../docs/testing.md)

---

## 1. Threat Model & Trust Boundaries

FrenchPath has **zero runtime backend** (`SPEC.md` §3 Invariant 1). Its "backend" is the client-side data engine (IndexedDB, backup/sync parsers, WebCrypto AES-256-GCM envelope, migration chain, FSRS worker, Vosk WASM worker), the static edge host (Vercel CDN / Netlify `_headers`), the build/CI supply chain, and the native desktop/mobile sandboxes (Tauri v2 / Capacitor 8).

Every hardening control in this plan maps to an explicit trust boundary:

| # | Trust Boundary | Untrusted Input / Threat Surface | Primary Code Surfaces |
|---|---|---|---|
| **TB-1** | **Browser / Static Edge** | Compromised asset/XSS injection, clickjacking, cross-origin form exfiltration, direct SVG script execution, header drift across Vercel/Netlify | `vercel.json`, `static/_headers`, `svelte.config.js`, `headers.spec.ts` |
| **TB-2** | **Encrypted Sync Envelope (`.fpsync`)** | Tampered envelope metadata, weak/empty passphrases bypassing UI checks, KDF iteration CPU-DoS, oversized salt/IV or malformed base64 | `src/lib/sync/crypto.ts`, `src/lib/sync/mergeFile.ts` |
| **TB-3** | **Backup & Sync Deserialization** | Untrusted JSON files (up to 50 MB), prototype pollution (`__proto__`/`constructor`/`prototype`), untyped migration crashes, unbounded arrays/strings causing OOM or storage exhaustion | `src/lib/pwa/backup.ts`, `src/lib/pwa/backupSchema.ts`, `src/lib/pwa/migrations.ts`, `src/lib/pwa/merge.ts` |
| **TB-4** | **Client DOM, Workers & Memory** | Unsafe HTML/script sinks, missing `rel="noopener noreferrer"` on external links, `blob:` object URL memory leaks (42 MB ASR model), accidental runtime external fetches | `src/lib/security/bundleHygiene.spec.ts`, `src/lib/speech/asr.ts`, `src/lib/speech/modelSource.ts` |
| **TB-5** | **Native Sandboxes (Tauri & Capacitor)** | Over-privileged Tauri IPC capabilities, `withGlobalTauri` exposure, CSP drift, Capacitor mixed-content/cleartext WebView settings, missing Android runtime permission scoping | `src-tauri/tauri.conf.json`, `src-tauri/capabilities/default.json`, `capacitor.config.ts` |
| **TB-6** | **Build-Time & CI/CD Supply Chain** | Unbounded/unverified build-time model fetches, unmonitored Rust crates (`Cargo.lock`), unpinned Actions, secret leaks in commits/PRs, stale npm advisories | `scripts/fetch-vosk-model.mjs`, `.github/dependabot.yml`, `.github/workflows/ci.yml`, new `security-audit.yml` |

> **Constitutional Gate (`SPEC.md` §3 / §10):** This plan **only tightens** security controls; it adds zero external origins, zero runtime trackers/backends, and zero `DB_VERSION` bumps. Any edit touching `SPEC.md` §3 CSP wording requires explicit owner sign-off; additive tightening (`frame-src 'none'`, `form-action 'self'`, HTTP CSP coverage) strengthens Invariant 4 without weakening it.

---

## 2. Empirical Security Audit Findings (`a4316de`)

| ID | Severity | Boundary | Verified Finding in Current Code / Live Production |
|---|---|---|---|
| **S1** | High | TB-1 (CSP / Edge) | Live `vercel.json:23` sends only `Content-Security-Policy: frame-ancestors 'none'` at the HTTP layer. Non-HTML assets (notably `/icon.svg`, which browsers can open directly) have no HTTP `default-src` / `script-src` protection. Both `svelte.config.js` and `tauri.conf.json` omit `form-action` (which does not fall back to `default-src`) and explicit `frame-src 'none'`. *(Verified empirically: `/` and `/200` emit distinct SvelteKit `<meta>` script hashes, so HTTP CSP must not set bare `default-src`/`script-src` on HTML routes or it will intersect and block SvelteKit hydration.)* |
| **S2** | High | TB-2 (Crypto) | `src/lib/sync/crypto.ts`: (a) AES-256-GCM does not bind envelope header metadata via `additionalData` (AAD), allowing unauthenticated tampering of `createdAt`/`formatVersion`; (b) `encryptedEnvelopeSchema` is not `.strict()` and allows arbitrary-length `salt`/`iv` instead of exact 16-byte salt and 12-byte GCM IV; (c) `iterations` permits `100_000..2_000_000` (allows KDF downgrade below OWASP 600k or mobile CPU-DoS at 2M); (d) `MIN_SYNC_PASSPHRASE_LENGTH = 8` is enforced only in `DataPortabilitySection.svelte:29`, while `encryptPayload()` / `exportSyncFile()` accept `""`. |
| **S3** | High | TB-3 (Deserialization) | `backup.ts:131` and `migrations.ts:55-58` parse and spread raw untrusted JSON (`{ ...old.payload, assessments: [] }`) before Zod runs, without stripping `__proto__`/`constructor`/`prototype` keys and without wrapping `migrateBackup` errors into `DataFileError`. `backupSchema.ts` lacks string-length caps (`ttsVoice`, `cardId`, `lessonId`, `refId`) and array-cardinality caps (`celebratedMilestones`, `confidenceSnapshots`, `skillProfile`, `progress`, `assessments`, `srsCards`, `stats`). |
| **S4** | Medium | TB-4 (Runtime & Memory) | `modelSource.ts:84` allocates a `blob:` URL for the 42.2 MB Vosk ZIP and `asr.ts:22` passes it to `createModel()` without ever revoking the object URL, pinning a 42 MB blob handle in tab memory. `bundleHygiene.spec.ts` does not guard against dangerous DOM sinks (`innerHTML`, `eval`, `new Function`), missing `rel="noopener noreferrer"` on `target="_blank"`, or accidental runtime `fetch('https://...')`. |
| **S5** | Medium | TB-5 (Native Sandboxes) | No automated test locks down `src-tauri/capabilities/default.json` (`["core:default"]`), `withGlobalTauri: false`, or `capacitor.config.ts` (`allowMixedContent`, `cleartext`, `allowNavigation`), allowing silent privilege creep during desktop/Android packaging. |
| **S6** | Medium | TB-6 (Supply Chain & CI) | `scripts/fetch-vosk-model.mjs:29` calls `fetch(UPSTREAM)` with no timeout, no streaming byte cap (`MAX_MODEL_BYTES`), no final-URL `https://` check after redirects, and still accepts `'FILL_ME_IN_STEP_3'` in its manifest regex. `.github/dependabot.yml` monitors `npm` and `github-actions`, but **omits `cargo`** (`/frenchpath/src-tauri`). No weekly scheduled posture audit workflow exists (`gitleaks` + `npm audit` + `cargo audit` + SHA-pin verification). |

---

## 3. Phased Hardening Implementation Plan

Designed to slot cleanly into **Wave 1** (or execute as a dedicated `hardening/security-and-data-engine` branch right alongside Wave 1) with zero breaking changes to existing user data or backups.

### Phase 1 — Dual-Layer Client-Side CSP & Edge Header Hardening (`S1`)

1. **Tighten HTML `<meta>` & Desktop CSP (`svelte.config.js`, `src-tauri/tauri.conf.json`):**
   - Add `'frame-src': ['none']` and `'form-action': ['self']` to `svelte.config.js` directives and matching `frame-src 'none'; form-action 'self'` to `src-tauri/tauri.conf.json`.
2. **Upgrade HTTP CSP & Anti-Clickjacking Headers (`vercel.json`, `static/_headers`):**
   - On `/(.*)` / `/*`, upgrade the HTTP `Content-Security-Policy` header from bare `frame-ancestors 'none'` to the full non-`script-src` baseline (deliberately omitting `default-src` and `script-src` on HTML so SvelteKit's per-page `<meta>` script hashes intersect cleanly without blocking hydration):
     ```text
     object-src 'none'; base-uri 'self'; frame-ancestors 'none'; frame-src 'none'; form-action 'self'; connect-src 'self' blob:; img-src 'self' data:; media-src 'self' blob:; worker-src 'self' blob:; manifest-src 'self'; style-src 'self' 'unsafe-inline'; upgrade-insecure-requests
     ```
   - Add `X-Frame-Options: DENY` on `/(.*)` / `/*` for legacy WebView defense-in-depth.
   - Add a dedicated rule on `/icon.svg` (and `/favicon.svg` if served directly):
     `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'`
     blocking any script execution if the SVG is opened directly.
3. **Prove Controls Hold (Unit + Live E2E):**
   - Update [headers.spec.ts](../frenchpath/src/lib/security/headers.spec.ts) with per-path header parsing for `vercel.json` and `static/_headers` asserting parity on `/*`, `/icon.svg`, `/og-card.png`, `svelte.config.js`, and `tauri.conf.json` (including `frame-src 'none'`, `form-action 'self'`, `X-Frame-Options: DENY`).
   - Extend `e2e/csp-blob.e2e.ts` (or a new assertion) verifying zero CSP violations across all core routes AND confirming HTTP CSP enforcement on preview/live builds.
4. **Vercel Client-Side Security Operations Note (`client-side-security`):**
   - Document in `docs/testing.md` / `docs/data-sovereignty.md`:
     - Vercel Page Integrity ($200/project/mo Pro/Enterprise script monitoring) is intentionally not enabled because FrenchPath ships zero third-party scripts, zero analytics/tag managers, and zero payment flows under strict `'self'` CSP.
     - Emergency header rollback/staging procedure via `vercel routes` (`Content-Security-Policy-Report-Only` -> diff -> publish) if a browser engine change ever triggers an unexpected CSP violation before a full redeploy.

---

### Phase 2 — Sync Crypto Envelope Hardening (`S2`)

1. **Authenticated Envelope v2 (Backward-Compatible Decrypt for v1) in [crypto.ts](../frenchpath/src/lib/sync/crypto.ts):**
   - Export `MIN_SYNC_PASSPHRASE_LENGTH = 8` from a single domain authority (`src/lib/sync/crypto.ts` or `mergeFile.ts`) and import it in `DataPortabilitySection.svelte` (eliminating UI-only validation drift).
   - Enforce minimum passphrase length (`>= 8`, trimmed/non-empty check) inside `encryptPayload()` and `exportSyncFile()`, throwing a typed `DataFileError('sync_passphrase_too_short', ...)` on violation (keep `decryptPayload()` tolerant of any passphrase length so legacy v1 files remain decryptable).
   - Bump newly written envelopes to `formatVersion: 2` while retaining full read compatibility for `formatVersion: 1`:
     - Bind canonical header metadata (`formatVersion`, `kdf.name`, `kdf.hash`, `kdf.iterations`, `kdf.salt`, `iv`, `createdAt`) as AES-256-GCM `additionalData` (AAD) on v2 encrypt/decrypt so any metadata tampering fails GCM authentication immediately.
     - Enforce `.strict()` on `encryptedEnvelopeSchema` (reject unknown top-level/kdf keys).
     - Validate exact decoded byte lengths before WebCrypto calls: `salt` MUST decode to `16` bytes (`24` base64 chars), `iv` MUST decode to `12` bytes (`16` base64 chars), rejecting malformed base64 cleanly as `DataFileError('sync_not_a_sync_file', ...)`.
     - Tighten `kdf.iterations`: v2 requires `600_000..1_000_000` (matches OWASP PBKDF2-SHA256 floor and prevents 2M-iteration mobile CPU-DoS); v1 read accepts `100_000..1_000_000`.
   - Replace byte-by-byte string concatenation in `toB64()` with chunked `String.fromCharCode.apply` (`0x8000` chunk size) to avoid O(N) string churn on multi-MB exports.
2. **Prove Controls Hold (`crypto.spec.ts` + `mergeFile.spec.ts`):**
   - Positive + negative tests:
     - v2 round-trip succeeds; mutating `createdAt` or `kdf.iterations` in a v2 envelope rejects with `WrongPassphraseError` (proving AAD enforcement).
     - Legacy v1 fixture still decrypts cleanly.
     - Empty/short passphrase (`""`, `"1234567"`) rejects at domain layer (`encryptPayload` / `exportSyncFile`) even without UI.
     - Invalid salt/IV lengths (`8` bytes, `100` bytes), extra unknown envelope keys, and `iterations: 50_000` or `iterations: 5_000_000` are rejected before `crypto.subtle.deriveKey` runs.

---

### Phase 3 — Backup & Sync Deserialization, Prototype Pollution & Schema Ceiling Hardening (`S3`)

1. **Safe JSON Parsing (`backup.ts`, `mergeFile.ts`):**
   - Add a shared `parseUntrustedJson(json: string)` helper using a `JSON.parse` reviver that strips own `__proto__`, `constructor`, and `prototype` keys at parse time (before any migration spread or merge touches the object).
   - Wrap `migrateBackup(raw)` in `validateAndParseBackup()` so any malformed v1/v2 shape throws typed `DataFileError('backup_invalid', ...)` instead of leaking raw `TypeError`/`Error`.
2. **Defensive Migration Validation (`migrations.ts`):**
   - Assert `old.payload` in `v2ToV3` is a non-null plain object (not array/primitive) and explicitly pick only the 7 known v2 store keys instead of blindly spreading `{ ...old.payload }`.
3. **Explicit String & Cardinality Ceilings (`backupSchema.ts`):**
   - Bound string identifier fields: `lessonId`, `cardId`, `contentId`, `assessmentId`, `refId` -> `.max(128)`; `ttsVoice` -> `.max(256)`; `targetExamDate` / `lastExportAt` -> `.max(64)`.
   - Bound per-store array lengths to generous but finite physical ceilings:
     - `skillProfile`: `.max(10)` (5 CEFR skills)
     - `progress`: `.max(500)` (58 units today)
     - `assessments`: `.max(500)`
     - `srsCards`: `.max(20_000)`
     - `stats`: `.max(20_000)` (~54 years of daily rows)
     - `reviewLog`: `.max(500_000)`
     - `settings.celebratedMilestones`: `.max(50)`
     - `settings.confidenceSnapshots`: `.max(100)`
4. **Prove Controls Hold (`backup.spec.ts`, `backupSchema.spec.ts`, `migrations.spec.ts`):**
   - Test payloads containing `{"__proto__": {"polluted": true}}` verify `({}).polluted === undefined` and clean rejection/stripping.
   - Test corrupted v2 (`payload: null`, `payload: []`) throws `DataFileError('backup_invalid')` and leaves existing IndexedDB untouched.
   - Test oversized `ttsVoice` (`> 256` chars), oversized `confidenceSnapshots` (`> 100`), and oversized `skillProfile` (`> 10`) are rejected before any DB write.

---

### Phase 4 — Client Runtime Hygiene, Memory & Static SAST Guards (`S4`, `S5`)

1. **Revoke 42 MB ASR Model Object URL (`asr.ts`, `modelSource.ts`):**
   - Return `{ url, revoke }` (or revoke inside `asr.ts` `finally` after `createModel(url)` resolves/rejects once Vosk finishes reading the blob — verify in `e2e/speak.e2e.ts` / unit test that `URL.revokeObjectURL` is called only after the worker consumes the URL, avoiding premature revocation while preventing permanent 42 MB retention).
2. **Expand Static Security Test Suite (`bundleHygiene.spec.ts`):**
   - Forbid dangerous runtime sinks across `src/` (excluding tests/paraglide): `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `\beval\s*\(`, `new\s+Function\s*\(`.
   - Assert every `<a ... target="_blank"` in `src/**/*.svelte` includes `rel="noopener noreferrer"`.
   - Assert zero direct runtime external `fetch('http://...')` or `fetch('https://...')` calls inside `src/`.
3. **Add Native Sandbox Security Regression Suite (`src/lib/security/nativeSandbox.spec.ts`):**
   - Assert `src-tauri/capabilities/default.json` permissions remain strictly `['core:default']` (no arbitrary `fs`, `shell`, or `http` wildcards).
   - Assert `src-tauri/tauri.conf.json` keeps `app.withGlobalTauri` falsy/absent and matches web CSP (`frame-src 'none'`, `form-action 'self'`, `object-src 'none'`).
   - Assert `capacitor.config.ts` does not enable `allowMixedContent`, `cleartext`, or external `allowNavigation` hosts.

---

### Phase 5 — Build-Time, Supply-Chain & CI/CD Security Hardening (`S6`)

1. **Harden Build-Time Model Downloader (`frenchpath/scripts/fetch-vosk-model.mjs`):**
   - Remove the stale `FILL_ME_IN_STEP_3` placeholder regex from line 15; require a strict 64-char lowercase hex SHA-256.
   - Add `AbortSignal.timeout(120_000)` on `fetch(UPSTREAM)`.
   - Verify final `res.url.startsWith('https://')` after redirects.
   - Stream response chunks with a hard `MAX_MODEL_BYTES` (`60 * 1024 * 1024`) ceiling before hashing so a compromised upstream cannot OOM the build host.
2. **Complete Dependabot Coverage (`.github/dependabot.yml`):**
   - Add a `cargo` ecosystem entry for `directory: /frenchpath/src-tauri` (weekly schedule, grouped minor/patch) so Tauri and Rust transitive dependencies receive security updates alongside `npm` and `github-actions`.
3. **Weekly Scheduled Security Posture Audit (`.github/workflows/security-audit.yml`):**
   - Schedule: weekly cron (`0 6 * * 1`) + `workflow_dispatch`.
   - Permissions: strictly `contents: read`; all actions pinned by full commit SHA; explicit job timeouts.
   - Checks:
     - Full-history `gitleaks git --redact --no-banner --exit-code 1 .` (pinned version + SHA-256 verified binary, matching `ci.yml`).
     - Shipped dependency audit (`npm audit --omit=dev --audit-level=high`) + full-tree audit delta report.
     - Rust crate vulnerability audit on `frenchpath/src-tauri/Cargo.lock` (`cargo audit` / RustSec advisory DB).
     - Action-pin verification script asserting zero unpinned `uses: owner/repo@vX` references in `.github/workflows/*.yml`.
   - Outputs a read-only findings report in the workflow summary (never auto-commits or auto-mutates).
4. **Local Pre-Commit Secret Scan Helper & Dependency-Intake Guard:**
   - Add `"security:scan": "gitleaks git --pre-commit --staged --redact --no-banner"` in `package.json` (documented in `docs/testing.md`) and enforce the 5-point dependency-intake checklist (exact package name, install scripts check, maintainer/age check, stdlib necessity, committed lockfile) in PR reviews touching `package.json` or `Cargo.toml`.
   - Add a `security_review` checklist section to `.github/PULL_REQUEST_TEMPLATE.md` for trigger-path PRs (CSP/headers, crypto/backup/sync, dependencies, CI/release workflows, native capabilities).

---

## 4. Verification & Proof-of-Control Matrix

Every control must have BOTH a positive test (valid flow works) and a negative test (attack/violation fails closed):

| Phase | Automated Verification Commands | Negative Proof Required |
|---|---|---|
| **Phase 1 (CSP & Edge)** | `npm run test:unit -- --run src/lib/security/headers.spec.ts`, `$env:PORT='4174'; npx playwright test e2e/csp-blob.e2e.ts`, live `HEAD` probe on `https://frenchpath.vercel.app` | Removing `frame-src`/`form-action`/`X-Frame-Options` or breaking `/icon.svg` `default-src 'none'` fails `headers.spec.ts`; live `/` and `/200` hydrate with 0 CSP console errors |
| **Phase 2 (Crypto)** | `npm run test:unit -- --run src/lib/sync/` | Tampered `createdAt`/iterations on v2 fails GCM; empty/7-char passphrase rejects at domain layer; wrong salt/IV length rejects before KDF |
| **Phase 3 (Backup/Schema)** | `npm run test:unit -- --run src/lib/pwa/` | `__proto__` payload does not pollute `Object.prototype`; malformed v2 returns `DataFileError` without touching IDB; oversized arrays/strings rejected |
| **Phase 4 (Runtime/Native)** | `npm run test:unit -- --run src/lib/security/` + `src/lib/speech/` | Synthetic `innerHTML` / missing `noopener` / extra Tauri permission fails unit suite; ASR blob URL cleanly revoked |
| **Phase 5 (Supply Chain)** | `npm run model:fetch`, `npm run verify:dist`, `gitleaks git --redact --no-banner --exit-code 1 .`, action-pin check | Corrupted/oversized model stream refused before disk write; unpinned `@v4` action fails audit script |

Full Definition-of-Done gate before merge:

```powershell
cd frenchpath
npm run spec:validate
npm run check
npm run lint
npm run test:unit -- --run
npm run content:validate
npm run content:proofread:launch
npm run vercel-build
$env:PORT = '4174'; npm run test:e2e
```
