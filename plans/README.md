# FrenchPath — Local Planning Workspace (`v1.0.0-beta.2` -> `v1.0.0` GA)

Active local plans and audit evidence consolidated for the `v1.0.0` GA track (baseline `main` at `a4316de`).

| Document | Purpose |
|---|---|
| [2026-12-15-v1-0-0-beta-2-cdn-arch-review.md](./2026-12-15-v1-0-0-beta-2-cdn-arch-review.md) | Empirical read-only audit of live `https://frenchpath.vercel.app` CDN headers, Service Worker caching, and client service architecture (`F1`–`F7`). |
| [2026-12-15-v1-0-0-ga-completeness-plan.md](./2026-12-15-v1-0-0-ga-completeness-plan.md) | Master 4-wave end-to-end roadmap (`v1.0.0-beta.3` hardening + tooling -> A1/A2 + `delf-a2` depth -> B1–C1 + exams curation -> native-speaker sign-off & `v1.0.0` GA), incorporating blind-spot fixes `B1`–`B6`. |
| [2026-12-15-security-and-data-engine-hardening-plan.md](./2026-12-15-security-and-data-engine-hardening-plan.md) | Dedicated 5-phase client-side security, dual-layer CSP, WebCrypto v2 envelope, deserialization/schema ceiling, native sandbox, and supply-chain hardening plan (`S1`–`S6`). |
| [2026-12-21-adversarial-quality-cicd-migration-review.md](./2026-12-21-adversarial-quality-cicd-migration-review.md) | Post-implementation adversarial, code-quality, CI/CD, and migration audit (`L1`–`L7`, `D1`–`D3`) verified green on `v1.0.0-beta.3`. |
| [2026-12-21-v1-1-learner-experience-program-plan.md](./2026-12-21-v1-1-learner-experience-program-plan.md) | Post-`v1.0.0` (`v1.1`) 6-wave Learner Experience & Pedagogy Program: DB v3/Backup v4 + `/practice` hub, studio offline French audio (Kokoro-82M + Piper), Verb/Grammar Trainer, Mistake & Faux-Amis Notebook, Scripted DELF Dialogues, and Whisper-tiny ONNX ASR + CSP `'unsafe-eval'` removal. |

## Suggested Execution Order

1. **Wave 1 + Security Phases 1–5 (`v1.0.0-beta.3`):** Fix `F1`–`F6`, `B2`–`B6`, and `S1`–`S6`, plus unified French/exam/Indic proofread exporter, `docs/proofread-signoff.json`, issue/PR templates, `release.yml`, and weekly `security-audit.yml`.
2. **Wave 2:** Deepen A1 `03–12`, A2 `01–12`, and `delf-a2.ts` (strictly append-only IDs).
3. **Wave 3:** Replace all 34 B1–C1 template packs + `delf-b1.ts`/`delf-b2.ts`/`dalf-c1.ts` -> `0` `content:proofread` flags -> blocking CI.
4. **Wave 4:** Distribute reviewer packets, record native-speaker sign-offs, graduate `BETA_LEVELS` & beta locales, complete manual phone QA, tag `v1.0.0`.
