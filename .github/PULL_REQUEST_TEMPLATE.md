## Summary

<!-- What changed and why, in a few sentences. -->

## Checks run

- [ ] `npm run check`
- [ ] `npm run lint`
- [ ] `npm run test:unit -- --run`
- [ ] `npm run test:e2e` (routes, backup or E2E helpers changed)
- [ ] `npm run spec:validate` (if `docs/spec/SPEC.md` changed)

## Security review

Complete this section when the PR touches any of the paths below. Delete it otherwise.

**Trigger paths:** `svelte.config.js`, `vercel.json`, `static/_headers`, `src-tauri/**`, `capacitor.config.ts`,
`src/lib/sync/**`, `src/lib/pwa/backup*.ts`, `src/lib/pwa/migrations.ts`, `package.json`, `package-lock.json`,
`Cargo.toml`, `.github/workflows/**`, `scripts/fetch-vosk-model.mjs`.

- [ ] **CSP and headers:** no new external origin; `vercel.json`, `static/_headers`, `svelte.config.js` and `tauri.conf.json` still agree, and `headers.spec.ts` passes.
- [ ] **Crypto, backup and sync:** untrusted input is validated before any database write; format changes stay readable for older files; new limits have a negative test.
- [ ] **Dependencies:** every new or bumped package passed the intake check below.
- [ ] **CI and release workflows:** actions are pinned to full commit SHAs (`npm run security:pins`), permissions stay `contents: read` unless justified here, no secrets echoed to logs.
- [ ] **Native capabilities:** Tauri `permissions` and Capacitor settings are unchanged, or the change is explained and `nativeSandbox.spec.ts` is updated on purpose.
- [ ] **Secrets:** `npm run security:scan` is clean on the staged changes.

### Dependency intake (for `package.json` or `Cargo.toml` changes)

- [ ] **Exact name:** the package name is spelled exactly as intended (no typosquat).
- [ ] **Install scripts:** checked for `preinstall` / `install` / `postinstall` scripts and justified any found.
- [ ] **Maintainer and age:** known maintainer, not brand new, recent releases look normal.
- [ ] **Necessity:** the standard library or an existing dependency cannot do this.
- [ ] **Lockfile:** the lockfile change is committed and contains only the expected packages.
