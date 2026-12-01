# Go/No-Go Follow-ups Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Land the three code follow-ups from the 2026-12-01 go/no-go review that already name a behavior: reject non-finite FSRS optimizer weights, keep a safety-copy blob URL until `pagehide`, and make the review end-to-end tests seed a known queue instead of skipping.

**Architecture:** The weight check is a pure predicate called from `runFsrsOptimizer` before the weights are returned. The download lifetime is a tiny browser helper used by Settings; ordinary exports still revoke on a timer, and only safety copies wait for `pagehide`. The five already-built Settings branches get Playwright coverage. Review end-to-end tests seed real `a1-unit-01` cards whose context-prompt shape is known, ordered by `due`.

**Tech Stack:** SvelteKit, TypeScript, Vitest (node), Playwright, ts-fsrs, IndexedDB.

**Spec:** `C:\Users\trish\OneDrive\Desktop\Projects\IndeFrancias\.superpowers\sdd\2026-12-01-go-no-go-review\report.md` (recommended follow-ups and the medium findings they point at).

**Working directory:** `frenchpath/` for every npm command. Paths below are repo-relative from the worktree root.

## Global Constraints

- No runtime backend, no in-app AI, offline-first. Do not add a network call.
- Do not change the card-schedule merge rule in `src/lib/pwa/merge.ts`. The review says that needs an ADR-9 decision that this plan does not make.
- Do not change backup import order (size → parse → checksum → migrate → Zod → clear+write). This plan does not edit `backup.ts`.
- Safety copies are the `download(true)` path only. Ordinary export and sync export still revoke their blob URL after 10 seconds.
- A safety-copy URL is revoked on `pagehide`, once. Do not reload the page in order to revoke it.
- Optimizer rejection must throw out of `runFsrsOptimizer` so `maybeRunFsrsOptimizer` keeps today's catch-and-ignore behavior and does not persist the bad vector.
- Conventional commits, no attribution footer. Commit from the worktree root. `git add` only the files the task names.
- TDD: write the test, watch it fail for the missing behavior, then implement. For the five Settings branches the UI already exists; the red run is the visibility assertion with the triggering action left out, then add the action and watch it pass.
- Before each task commit: `npm run test:unit -- --run` from `frenchpath/`. Tasks that edit e2e also run the Playwright files they name (`npx playwright test <files>`, not `npm run test:e2e`, which reinstalls browsers).

## Out of scope

- Card-merge rule and any ADR-9 edit.
- Not merging PRs #35 and #38.
- Announcement gates (domain, real-device backup, phone checks, native-speaker proofread, phone upgrade, English-Skip → Hindi).
- Medium and low findings the review listed and did not put in the recommended follow-ups.

## Review Focus

- `NaN` and `Infinity` are both rejected; a finite vector of the wrong length is still rejected; `0` and `-0` are finite and must be accepted.
- A safety-copy URL is not revoked by the 10s timer; an ordinary export is not held until `pagehide`.
- `pagehide` revokes that URL once (the listener removes itself).
- "Restore anyway" / "Merge anyway" completes without a download. The preview stays open when the copy fails.
- A second open IndexedDB connection makes Reset show the blocked message; closing it shows `reset-complete` and does not reload.
- Seeded review cards use `skill: 'reading'` and `stability` below 21 so the ASR stub cannot turn them into speak or type cards. Queue order is ascending `due`.

---

### Task 1: Reject non-finite optimizer weights

**Files:**
- Modify: `frenchpath/src/lib/srs/optimizer.ts`
- Test: `frenchpath/src/lib/srs/optimizer.spec.ts`

**Interfaces:**
- Consumes: `generatorParameters` from `ts-fsrs` (already imported in `optimizer.ts`). `Number.isFinite`.
- Produces: `assertUsableOptimizerWeights(weights: readonly number[], expectedLength: number): void`. Throws `Error` whose message is `` `optimizer returned ${weights.length} weights, expected ${expectedLength}` `` when the length differs, and `optimizer returned a non-finite weight` when any entry is not finite. Length is checked first. `runFsrsOptimizer` calls it with `res.weights` and `generatorParameters().w.length` in place of the existing length `if`, and still returns `{ weights: res.weights, reviewCount, optimizedAt: Date.now() }` only when the assertion returns.

- [ ] **Step 1: Write the failing test**

Add `assertUsableOptimizerWeights` to the existing import from `./optimizer`, and add `import { generatorParameters } from 'ts-fsrs'`. Then append:

```ts
describe('assertUsableOptimizerWeights', () => {
	const expected = generatorParameters().w.length;
	const usable = () => Array.from({ length: expected }, () => 0.5);

	it('accepts a finite vector of the scheduler length, including 0 and -0', () => {
		const weights = usable();
		weights[0] = 0;
		weights[1] = -0;
		expect(() => assertUsableOptimizerWeights(weights, expected)).not.toThrow();
	});

	it('rejects a non-finite weight', () => {
		for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
			const weights = usable();
			weights[3] = bad;
			expect(() => assertUsableOptimizerWeights(weights, expected)).toThrow(
				/non-finite weight/
			);
		}
	});

	it('rejects the wrong length before it looks at finiteness', () => {
		expect(() => assertUsableOptimizerWeights([Number.NaN], expected)).toThrow(
			/returned 1 weights, expected/
		);
	});
});
```

- [ ] **Step 2: Run the test and watch it fail**

Run from `frenchpath/`: `npx vitest run src/lib/srs/optimizer.spec.ts`

Expected: FAIL because `assertUsableOptimizerWeights` is not exported.

- [ ] **Step 3: Implement the assertion and call it from `runFsrsOptimizer`**

Add the exported function next to the other pure helpers. Replace the length `if` inside `runFsrsOptimizer` with `assertUsableOptimizerWeights(res.weights, expected)`. Do not change `maybeRunFsrsOptimizer`.

- [ ] **Step 4: Run the test and the unit suite**

`npx vitest run src/lib/srs/optimizer.spec.ts` then `npm run test:unit -- --run`. Expected: PASS, no warnings from this file.

- [ ] **Step 5: Commit**

```bash
git add frenchpath/src/lib/srs/optimizer.ts frenchpath/src/lib/srs/optimizer.spec.ts
git commit -m "fix(srs): reject non-finite optimizer weights"
```

---

### Task 2: Hold a safety-copy blob URL until pagehide

**Files:**
- Create: `frenchpath/src/lib/pwa/blobDownload.ts`
- Create: `frenchpath/src/lib/pwa/blobDownload.spec.ts`
- Modify: `frenchpath/src/routes/settings/+page.svelte` (`saveViaBrowser` and its call sites only)

**Interfaces:**
- Consumes: `URL.createObjectURL`, `document.createElement`, `window` `pagehide`.
- Produces: `export const BLOB_URL_REVOKE_DELAY_MS = 10_000` and `export function saveJsonDownload(json: string, filename: string, holdUntilPageHide: boolean): void`. When `holdUntilPageHide` is false, revoke that URL after `BLOB_URL_REVOKE_DELAY_MS` and do not listen for `pagehide`. When true, do not start that timer; add a `pagehide` listener that revokes the URL and removes itself. The blob type stays `application/json`. The anchor uses `link.download = filename` and `link.click()`.
- Settings: delete the local `REVOKE_URL_DELAY_MS` and `saveViaBrowser`. `download()` calls `saveJsonDownload(json, filename, isSafetyCopy)` on the web branch. `syncExport()` calls `saveJsonDownload(json, filename, false)`. Native export is unchanged.

- [ ] **Step 1: Write the failing test**

`blobDownload.spec.ts` stubs `document`, `URL`, and `window`, and uses `vi.useFakeTimers()`. One anchor object records `href`, `download`, and `click` count.

```ts
it('revokes an ordinary export after the delay and ignores pagehide', () => {
	saveJsonDownload('{}', 'frenchpath-backup-2026-12-01.json', false);
	expect(anchor.click).toHaveBeenCalledOnce();
	expect(revoked).toEqual([]);
	window.dispatchEvent(new Event('pagehide'));
	expect(revoked).toEqual([]);
	vi.advanceTimersByTime(BLOB_URL_REVOKE_DELAY_MS);
	expect(revoked).toEqual(['blob:test']);
});

it('holds a safety copy until pagehide and does not revoke it on the timer', () => {
	saveJsonDownload('{}', 'frenchpath-backup-2026-12-01.json', true);
	vi.advanceTimersByTime(BLOB_URL_REVOKE_DELAY_MS);
	expect(revoked).toEqual([]);
	window.dispatchEvent(new Event('pagehide'));
	expect(revoked).toEqual(['blob:test']);
	window.dispatchEvent(new Event('pagehide'));
	expect(revoked).toEqual(['blob:test']);
});
```

`URL.createObjectURL` returns `'blob:test'`. Implement the stubs so `addEventListener('pagehide', fn)` stores `fn` and `dispatchEvent` calls it. `removeEventListener` drops it.

- [ ] **Step 2: Run the test and watch it fail**

`npx vitest run src/lib/pwa/blobDownload.spec.ts`

Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement `saveJsonDownload` and switch Settings onto it**

Behavior is fully determined by the tests and the Interfaces block. In `+page.svelte`, only the download helper and the two web call sites change.

- [ ] **Step 4: Run the tests**

`npx vitest run src/lib/pwa/blobDownload.spec.ts` then `npm run test:unit -- --run`. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frenchpath/src/lib/pwa/blobDownload.ts frenchpath/src/lib/pwa/blobDownload.spec.ts frenchpath/src/routes/settings/+page.svelte
git commit -m "fix(backup): keep safety-copy downloads until pagehide"
```

---

### Task 3: Cover the five untested Settings branches

**Files:**
- Modify: `frenchpath/e2e/backup.e2e.ts`
- Modify: `frenchpath/e2e/sync.e2e.ts`
- Modify: `frenchpath/e2e/settings.e2e.ts`

**Interfaces:**
- Consumes: existing helpers `gotoHome`, `completeLesson`, `exportBackupViaSettings`, `importBackupFile` from `frenchpath/e2e/helpers.ts`. Sync file setup already in `sync.e2e.ts` (`exportSyncJson`, `chooseSyncFile`, passphrase). `exportBackup` hashes with `crypto.subtle.digest`; replacing `SubtleCrypto.prototype.digest` with a function that returns `Promise.reject(new Error('digest failed'))` makes `download(true)` return false. Restore the prototype in a `finally` path the test always runs.
- Produces: no new production API. Three tests:
  1. Backup: with progress on device, import a real backup, break `digest`, click `import-confirm`. `safety-copy-failed` and `import-confirm-anyway` are visible, `import-preview` stays open, `restore-complete` is absent. Restore `digest`, click `import-confirm-anyway`, and `restore-complete` becomes visible. No `download` event is waited on for the failed copy.
  2. Sync: same shape with `sync-confirm`, `sync-safety-copy-failed`, `sync-confirm-anyway`, `sync-preview`, then `sync-complete` after anyway. Passphrase stays filled.
  3. Reset: after Settings is interactive, `page.evaluate` opens `indexedDB.open('frenchpath')` and keeps that connection on `window`. Click `reset-progress` then `reset-confirm`. `settings-message` contains `Close other FrenchPath tabs`. Close the held connection. `reset-complete` becomes visible and `reset-reload` is visible. The page does not navigate (`page.url()` still ends with `/settings`).

- [ ] **Step 1: Write the three tests with the triggering click commented out or placed after a failing assertion**

First run each new test so the "element is visible" assertion fails because the click that opens the branch has not happened yet. Record that failure.

- [ ] **Step 2: Enable the triggering actions**

Put the clicks back. The product code for these branches already exists; do not change `+page.svelte` unless a test shows the branch does not appear.

- [ ] **Step 3: Run the three files**

From `frenchpath/`: `npx playwright test e2e/backup.e2e.ts e2e/sync.e2e.ts e2e/settings.e2e.ts`

Expected: the new tests pass, and the existing tests in those files still pass. Then `npm run test:unit -- --run` (no unit change expected).

- [ ] **Step 4: Commit**

```bash
git add frenchpath/e2e/backup.e2e.ts frenchpath/e2e/sync.e2e.ts frenchpath/e2e/settings.e2e.ts
git commit -m "test(settings): cover safety-copy failure and blocked reset"
```

---

### Task 4: Seed a known review queue so end-to-end tests cannot skip

**Files:**
- Modify: `frenchpath/e2e/helpers.ts`
- Modify: `frenchpath/e2e/review-end.e2e.ts`
- Modify: `frenchpath/e2e/review-keys.e2e.ts`
- Modify: `frenchpath/e2e/review-grade.e2e.ts`

**Interfaces:**
- Consumes: `loadUnitForE2e` (already private in `helpers.ts`; use it from the new helper in that file). `buildContextPrompt` from `src/lib/srs/contextCard.ts`. `createSrsCard` from `src/lib/srs/fsrs.ts`. IndexedDB database `frenchpath` version 2, store `srsCards`. `getDueCards` returns soonest `due` first. `presentationFor` shows a context card when a prompt exists, the card is not mature (`stability` < 21), mode is read, and `skill` is not a speaking skill. No prompt becomes a flip card.
- Produces: `export async function seedReviewQueue(page: Page, kinds: Array<'choice' | 'flip'>): Promise<void>`. It loads `a1-unit-01`, classifies cards with `buildContextPrompt` (choices length 4 → choice; `null` → flip), and writes one card per `kinds` entry using the known ids in this order when they classify that way: choice `a1-greet-bonjour`, `a1-greet-salut`, `a1-greet-merci`, `a1-greet-aurevoir`; flip `a1-noun-ami`, `a1-noun-amie`. `cardId` is `a1-unit-01:${contentId}`. `skill` is `'reading'`. `cefrLevel` is `'A1'`. Start from `createSrsCard`, then set `due` for index `i` to `new Date(Date.now() - (kinds.length - i) * 86_400_000)` so index 0 is the oldest due and comes first in the queue. `stability` stays the new-card value from `createSrsCard` (below 21). Put the records with `srsCards.put` after `gotoHome` has created the database. Clear any existing `srsCards` in that transaction before putting, so a previous lesson cannot change the queue.
- Each test below calls `seedReviewQueue` instead of `completeLesson`, then `page.goto('/review')`. Delete every `test.skip(...)` in these three files. If the seeded queue is the wrong shape, the test fails.
  - `review-keys.e2e.ts` number-key test: `['choice', 'choice']`. Leave the recall-box test on `completeLesson` and `?mode=type`; it has no skip.
  - `review-end.e2e.ts` first three tests: `['choice', 'choice']`. The flip-card end test: `['choice', 'flip']` so End session exists after the choice card is continued, and the next card is the flip card.
  - `review-grade.e2e.ts` both tests: `['flip', 'flip', 'flip']` so a double advance has a next card. `reachFlipCard` is unnecessary once the first card is a flip card; open `/review` and use the reveal button directly. Delete the `reachFlipCard` import if nothing else uses it.

- [ ] **Step 1: Point the tests at `seedReviewQueue` and delete every `test.skip` before the helper exists**

Run `npx playwright test e2e/review-keys.e2e.ts`. Expected: FAIL because `seedReviewQueue` is not exported. Then implement the helper. Do not commit a test that still contains `test.skip`.

- [ ] **Step 2: Run the three review files**

`npx playwright test e2e/review-end.e2e.ts e2e/review-keys.e2e.ts e2e/review-grade.e2e.ts`

Expected: every test in those files runs and passes (Playwright reports 0 skipped for these files). Then `npm run test:unit -- --run`.

- [ ] **Step 3: Commit**

```bash
git add frenchpath/e2e/helpers.ts frenchpath/e2e/review-end.e2e.ts frenchpath/e2e/review-keys.e2e.ts frenchpath/e2e/review-grade.e2e.ts
git commit -m "test(review): seed a known queue instead of skipping"
```
