import { test, expect, type Page } from '@playwright/test';

// Probes the real (built) CSP for the two blob: usages in the speech feature.
// Locks SPEC invariant 4 amendment (c), owner-approved 2026-11-10: media-src 'self' blob: and
// connect-src 'self' blob:. Before the amendment both probes were confirmed violations (slice A6).

/** Runs fetch(url) inside a blob: worker (the way vosk-browser loads its model); returns the outcome. */
async function fetchInBlobWorker(page: Page, target: 'same-origin' | 'blob'): Promise<string> {
	return page.evaluate(async (kind) => {
		const url = kind === 'blob' ? URL.createObjectURL(new Blob(['model'])) : location.origin + '/';
		// Worker console output is not forwarded to the page, so the worker reports the outcome.
		const src = `fetch(${JSON.stringify(url)}).then(() => postMessage('ok'), (e) => postMessage('blocked: ' + e.message));`;
		const worker = new Worker(URL.createObjectURL(new Blob([src])));
		return new Promise<string>((resolve) => (worker.onmessage = (e) => resolve(String(e.data))));
	}, target);
}

test('RecordCompare: a blob: recording URL can be played (media-src)', async ({ page }) => {
	// RecordCompare.svelte playBack plays the learner's recording from a blob: URL.
	const errors: string[] = [];
	page.on('console', (msg) => {
		// Only violations naming this cause, so a failure points at media-src/blob:.
		if (/media-src|blob:/i.test(msg.text()) && /content security policy/i.test(msg.text()))
			errors.push(msg.text());
	});
	await page.goto('/');
	await page.evaluate(async () => {
		// Same shape as RecordCompare: new Audio(URL.createObjectURL(blob)).play()
		const url = URL.createObjectURL(new Blob([new Uint8Array(64)], { type: 'audio/webm' }));
		await new Audio(url).play().catch(() => undefined);
	});
	await page.waitForTimeout(500);
	expect(errors).toEqual([]);
});

test('control: a blob: worker can fetch a same-origin URL', async ({ page }) => {
	await page.goto('/');
	expect(await fetchInBlobWorker(page, 'same-origin')).toBe('ok');
});

test('Speaking pack: a blob: model URL can be fetched in a worker (connect-src)', async ({
	page
}) => {
	// modelSource.ts getModelUrl returns a blob: URL that vosk-browser fetches inside its blob: worker.
	// A connect-src block surfaces as 'blocked: ...' from the worker (worker console is not forwarded).
	await page.goto('/');
	expect(await fetchInBlobWorker(page, 'blob')).toBe('ok');
});

test('page CSP forbids embedding and cross-origin form posts (frame-src, form-action)', async ({
	page
}) => {
	const violations: string[] = [];
	page.on('console', (msg) => {
		if (/content security policy/i.test(msg.text())) violations.push(msg.text());
	});
	await page.goto('/');

	const csp = await page
		.locator('meta[http-equiv="content-security-policy" i]')
		.getAttribute('content');
	expect(csp).toContain("frame-src 'none'");
	expect(csp).toContain("form-action 'self'");

	// An injected iframe must be refused even for a same-origin target.
	await page.evaluate(() => {
		const frame = document.createElement('iframe');
		frame.src = location.origin + '/';
		document.body.append(frame);
	});
	await expect.poll(() => violations.some((v) => /frame-src/i.test(v))).toBe(true);

	// A form pointed at another origin must not be submitted.
	await page.evaluate(() => {
		const form = document.createElement('form');
		form.action = 'https://example.invalid/collect';
		form.method = 'post';
		document.body.append(form);
		form.requestSubmit();
	});
	await expect.poll(() => violations.some((v) => /form-action/i.test(v))).toBe(true);
	expect(page.url()).not.toContain('example.invalid');
});
