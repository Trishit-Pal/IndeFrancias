# FrenchPath — ML Roadmap (Post-Launch)

Privacy-first, offline-only. No user accounts. All inference on-device unless noted as build-time CI.

## Principles

1. **No runtime cloud ML** at launch — learner data never leaves the device.
2. **Progressive enhancement** — speech features degrade gracefully on non-Chromium browsers.
3. **Interpretable first** — FSRS-6 and rule-based rubrics before neural models.
4. **Opt-in data flywheel (future)** — anonymized aggregate export only, no PII.

## Phase V1 — 4–8 weeks post-launch

### On-device personalization — ✅ shipped in M2.6 (2026-07-11)

| Feature | Data source | Approach |
|---------|-------------|----------|
| FSRS parameter optimization | `reviewLog` store (≥500 reviews) | `src/lib/srs/optimizer.ts` + `optimizer.worker.ts`, `fsrs-browser` (official open-spaced-repetition WASM build) in a Web Worker. See CAP-SRS in the spec. |
| Adaptive unit suggestions | `skillProfile` store | `src/lib/gamification/adaptiveSuggestions.ts` on home CoachTip |
| Retention forecast UI | `srsCards` FSRS state | Pure math via `ts-fsrs` — no ML |

**Why not deep learning:** sparse per-user data; FSRS-6 already SOTA for SRS; mobile training cost is high.

### Speech & writing (V1) — ✅ shipped in M2.6 (2026-07-11)

| Feature | Technology | Notes |
|---------|------------|-------|
| Pronunciation scoring | **Vosk (`vosk-browser`, on-device WASM)** | Corrected from the original Web Speech API plan: `webkitSpeechRecognition` streams raw audio to Google's servers, which violates invariants 1/2 (on-device only, zero runtime AI). Vosk runs the recognizer entirely on-device (Kaldi WASM); word-level confidence via `scorePronunciation()`. See CAP-SPEAK in the spec. |
| Shadowing mode | Audio + transcript scroll sync | No ML — UX pattern. Shipped (`ShadowingPlayer.svelte`, CAP-TTS). |
| Writing rubric feedback | JSON rule patterns | e.g. `je suis` + age → suggest `j'ai`; `avoir faim` errors. Shipped (`rubric.ts`, CAP-CONTENT/CAP-EX). |

## Phase V2 — 3–6 months post-launch

| Feature | Technology | Notes |
|---------|------------|-------|
| On-device writing LLM | Transformers.js + Qwen2.5-0.5B-Instruct or Phi-3-mini | WebGPU when available; rubric fallback |
| On-device ASR upgrade (CSP hardening) | `onnxruntime-web` + Moonshine / Whisper tiny/base WASM | Immediate post-GA security milestone: replaces unmaintained `vosk-browser@0.0.8` (which requires `'unsafe-eval'` + `uuid@7`) so `svelte.config.js` and `tauri.conf.json` drop `'unsafe-eval'` in favour of `'wasm-unsafe-eval'`. |
| DALF C1 prep module | Content + exam schema | No ML required for MVP |

## Build-time only (CI / scripts)

| Feature | Technology | Notes |
|---------|------------|-------|
| Content drafting | Anthropic Claude (`claude-sonnet-4-6`) | Existing `scripts/generate-content.ts` |
| French QA flags | `scripts/proofread-report.ts` | Duplicate IDs, English in French fields, gender heuristics |
| Optional CI enrichment | LanguageTool public API | Rate-limited; never in runtime app |

## Future data schema (opt-in export)

```typescript
interface AnonymizedLearningExport {
  schemaVersion: number;
  reviewCount: number;
  avgRetention: number;
  errorPatterns: string[]; // aggregate rule IDs, not raw answers
  locale: string;
  deviceClass: 'mobile' | 'desktop';
}
```

Store implementation spec in `docs/ml-data-schema.md` when V1 personalization ships.

## Architecture (target state)

```
reviewLog → FSRS optimizer (Worker) → custom weights in settings
lesson scores → skillProfile → adaptive recommendations UI
writing input → rule engine (V1) → on-device LLM (V2, optional)
speech input → Web Speech API (V1) → Whisper WASM (V2, optional)
```

## Explicit non-goals

- Cloud sync for ML training
- PostHog / third-party behavioral analytics
- Server-side inference
- B1+ content generation blocking launch (separate milestone — see [content-curation.md](./content-curation.md))

## Deferred UI (post-launch)

### PathScene3D / WebGL path ribbon

**Status:** deferred. Launch uses the responsive SVG Riviera Atlas in [`VoyageMap.svelte`](../frenchpath/src/lib/path/VoyageMap.svelte) (replacing the earlier `PathScene.svelte` under ADR-8 and ADR-11) and CSS/SVG celebrations in [`CelebrationScene.svelte`](../frenchpath/src/lib/celebration/CelebrationScene.svelte). A full path ribbon in WebGL is a separate, heavier surface.

**Rationale:**

- 58-unit path scales cleanly as a lightweight cartographic SVG atlas on low-end Android devices
- WebGL ribbon adds bundle weight and GPU variance on low-end devices
- Celebrations stay CSS/SVG-only (zero Three.js/WebGL bundle cost)

**Future criteria to implement:**

1. Lazy-loaded `PathScene3D.svelte` (code-split; not on critical path)
2. `prefers-reduced-motion` and low-end GPU fallback to `VoyageMap.svelte`
3. Lighthouse performance budget check before enabling by default
