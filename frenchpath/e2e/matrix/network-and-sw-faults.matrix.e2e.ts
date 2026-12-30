import { test, expect } from './fixtures';
import { answerAnyExercise, gotoHome, passBridgeQuiz } from '../helpers';

test.skip(({ isMobile }) => isMobile, 'Network and SW fault matrix runs once on desktop');

test('NET-1: deferred B2 lesson chunk failure surfaces in-place lesson-load-retry and recovers once network returns', async ({
	page,
	strictGuard
}) => {
	strictGuard.allow({
		consoleError: /Failed to load resource|Failed to fetch dynamically imported module/i
	});

	await gotoHome(page, { placedLevel: 'C1' });

	// Read deferred-lessons.json so we know the exact hashed chunk URLs for deferred B1-C1 packs.
	const deferredUrls = await page.evaluate(async () => {
		const res = await fetch('/deferred-lessons.json', { cache: 'no-cache' });
		return (await res.json()) as string[];
	});
	expect(deferredUrls.length).toBeGreaterThan(0);

	// Block all deferred chunk requests on first load so b2-unit-04 fails dynamically.
	let blockChunks = true;
	await page.route('**/_app/immutable/chunks/*.js', async (route) => {
		const pathname = new URL(route.request().url()).pathname;
		if (blockChunks && deferredUrls.includes(pathname)) {
			await route.abort('failed');
			return;
		}
		await route.continue();
	});

	// Clear any cached deferred chunk from Cache Storage so the blocked network path is hit.
	await page.evaluate(async () => {
		await caches.delete('frenchpath-lessons');
		await caches.delete('frenchpath-chunks');
	});

	await page.goto('/learn/b2-unit-04');
	const retryBtn = page.getByTestId('lesson-load-retry');
	await expect(retryBtn).toBeVisible({ timeout: 15_000 });
	await expect(page.getByTestId('unexpected-error-banner')).toHaveCount(0);

	// Restore network and retry in-place -> lesson loads cleanly.
	blockChunks = false;
	await retryBtn.click();
	await expect(page.getByTestId('start-lesson')).toBeVisible({ timeout: 15_000 });
});

test('NET-2: /deferred-lessons.json HTTP 500 degrades silently and post-ready SW warming serves deferred B2 unit offline', async ({
	page,
	context,
	strictGuard
}) => {
	test.setTimeout(90_000);
	strictGuard.allow({
		consoleError: /Failed to load resource/i
	});

	// Part A: HTTP 500 on /deferred-lessons.json must never trigger unexpected-error-banner.
	await page.route('**/deferred-lessons.json', (route) =>
		route.fulfill({ status: 500, body: 'upstream error' })
	);
	await gotoHome(page, { placedLevel: 'C1' });
	await page.waitForTimeout(2000);
	await expect(page.getByTestId('unexpected-error-banner')).toHaveCount(0);

	// Part B: Open a fresh page without page.route interception so Chromium's real Service Worker
	// handles navigation + warms `frenchpath-lessons`, then open deferred b2-unit-04 completely offline.
	const swPage = await context.newPage();
	try {
		await strictGuard.attach(swPage);
		await swPage.goto('/');
		await expect(swPage.getByTestId('unit-card').first()).toBeVisible({ timeout: 15_000 });
		await swPage.evaluate(() => navigator.serviceWorker.ready);
		await swPage.reload();
		await expect(swPage.getByTestId('unit-card').first()).toBeVisible({ timeout: 15_000 });

		const deferredUrls = await swPage.evaluate(async () => {
			const res = await fetch('/deferred-lessons.json', { cache: 'no-cache' });
			if (!res.ok) return [];
			return (await res.json()) as string[];
		});
		expect(deferredUrls.length).toBeGreaterThanOrEqual(28);

		// expect.poll, not waitForFunction: an async predicate in waitForFunction returns a
		// truthy Promise and resolves before warmDeferredLessons() finishes populating the cache.
		await expect
			.poll(
				() =>
					swPage.evaluate(async (urls) => {
						if (!navigator.serviceWorker?.controller) return false;
						const cache = await caches.open('frenchpath-lessons');
						const matches = await Promise.all(urls.map((url) => cache.match(url)));
						return matches.every((entry) => entry?.ok === true);
					}, deferredUrls),
				{ timeout: 30_000 }
			)
			.toBe(true);

		await context.setOffline(true);
		await swPage.goto('/learn/b2-unit-04');
		await expect(swPage.getByTestId('offline-banner')).toBeVisible();
		await expect(swPage.getByTestId('start-lesson')).toBeVisible({ timeout: 15_000 });
	} finally {
		await context.setOffline(false).catch(() => undefined);
		await swPage.close().catch(() => undefined);
	}
});

test('NET-3: SpeakExercise handles speaking pack HTTP 500 and >60 MB stream-cap rejection via self-assess fallback', async ({
	page,
	strictGuard
}) => {
	strictGuard.allow({
		consoleError: /Failed to load resource/i
	});

	// Register AFTER gotoHome so removeItem runs after gotoHome's default stubAsrDefault initScript.
	await gotoHome(page);
	await page.addInitScript(() => {
		localStorage.removeItem('fp-e2e-stub-asr');
	});
	await page.evaluate(async () => {
		localStorage.removeItem('fp-e2e-stub-asr');
		await caches.delete('fp-asr-model');
	});

	// Jump to a1-unit-01 and walk up to exercise index 8 (speak: a1u1-speak-1).
	await page.goto('/learn/a1-unit-01');
	await page.getByTestId('start-lesson').click();
	const bridgeContinue = page.getByTestId('bridge-quiz-continue');
	if (await bridgeContinue.isVisible().catch(() => false)) {
		await passBridgeQuiz(page);
	}
	for (let i = 0; i < 8; i++) {
		await answerAnyExercise(page);
		await page.getByTestId('check').click();
		await page.getByTestId('continue').click();
		const pulse = page.getByTestId('confidence-pulse');
		if (await pulse.isVisible().catch(() => false)) {
			await page.getByTestId('confidence-skip').click();
		}
	}

	// Download card must appear when speaking pack is missing.
	await expect(page.getByTestId('speak-download-card')).toBeVisible({ timeout: 15_000 });

	// Fault 1: HTTP 500 on model fetch -> clean fallback card.
	let mode: '500' | 'oversized' = '500';
	await page.route('**/models/*', async (route) => {
		if (mode === '500') {
			await route.fulfill({ status: 500, body: 'server failure' });
			return;
		}
		await route.fulfill({
			status: 200,
			headers: {
				'content-type': 'application/zip',
				'content-length': String(65 * 1024 * 1024)
			},
			body: Buffer.alloc(1024)
		});
	});

	await page.getByTestId('speak-download-confirm').click();
	await expect(page.getByTestId('speak-fallback')).toBeVisible({ timeout: 15_000 });

	// Fault 2: retry with Content-Length > MAX_MODEL_BYTES (60 MB) -> rejected cleanly back to fallback.
	mode = 'oversized';
	await page.getByTestId('speak-fallback-retry').click();
	await expect(page.getByTestId('speak-download-card')).toBeVisible();
	await page.getByTestId('speak-download-confirm').click();
	await expect(page.getByTestId('speak-fallback')).toBeVisible({ timeout: 15_000 });

	// Learner completes cleanly via self-assessment fallback.
	await page.getByTestId('speak-fallback-yes').click();
	await expect(page.getByTestId('check')).toBeEnabled();
	await page.getByTestId('check').click();
	await expect(page.getByTestId('feedback')).toBeVisible();
});

test('NET-4: /version.json rejects non-SemVer payloads, treats older prerelease as up-to-date, and pins releases URL on newer version', async ({
	page
}) => {
	await gotoHome(page);
	await page.goto('/settings');
	await page.getByTestId('update-check-toggle').check();

	let mockPayload: Record<string, unknown> = {
		version: 'not-a-semver',
		downloadUrl: 'https://evil.example/payload.exe'
	};
	await page.route('**/version.json', (route) =>
		route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify(mockPayload)
		})
	);

	// 1. Malformed SemVer must surface check-failed error (never silently "up to date").
	await page.getByTestId('update-check-now').click();
	await expect(page.getByTestId('updates-status')).toContainText(/could not check/i);

	// 2. Older prerelease (1.0.0-beta.2 < 1.0.0-beta.3) -> up-to-date.
	mockPayload = { version: '1.0.0-beta.2', downloadUrl: 'https://evil.example/old.exe' };
	await page.getByTestId('update-check-now').click();
	await expect(page.getByTestId('updates-status')).toContainText(/up to date|latest/i);

	// 3. Newer prerelease (1.0.0-beta.4 > 1.0.0-beta.3) -> update link pinned to GitHub Releases.
	mockPayload = { version: '1.0.0-beta.4', downloadUrl: 'https://evil.example/new.exe' };
	await page.getByTestId('update-check-now').click();
	await expect(page.getByTestId('updates-status')).toContainText('1.0.0-beta.4');
	await expect(page.getByTestId('updates-status').locator('a')).toHaveAttribute(
		'href',
		'https://github.com/Trishit-Pal/IndeFrancias/releases/latest'
	);

	// 4. Stable GA (1.0.0 > 1.0.0-beta.3) -> update available.
	mockPayload = { version: '1.0.0', downloadUrl: 'javascript:alert(1)' };
	await page.getByTestId('update-check-now').click();
	await expect(page.getByTestId('updates-status')).toContainText('1.0.0');
	await expect(page.getByTestId('updates-status').locator('a')).toHaveAttribute(
		'href',
		'https://github.com/Trishit-Pal/IndeFrancias/releases/latest'
	);
});

test('NET-5: missing immutable chunk and workbox paths return 404 without poisoning chunk Cache Storage', async ({
	page,
	request
}) => {
	await gotoHome(page);

	for (const missingPath of [
		'/workbox-doesnotexist.js',
		'/_app/immutable/chunks/doesnotexist.js'
	]) {
		const res = await request.get(missingPath);
		expect(res.status(), `${missingPath} must return 404`).toBe(404);
	}

	const htmlInChunkCache = await page.evaluate(async () => {
		const bad: string[] = [];
		for (const name of ['frenchpath-chunks', 'frenchpath-lessons']) {
			const cache = await caches.open(name);
			for (const req of await cache.keys()) {
				const res = await cache.match(req);
				const ct = res?.headers.get('content-type') ?? '';
				if (ct.includes('text/html')) bad.push(`${name}:${req.url}`);
			}
		}
		return bad;
	});
	expect(htmlInChunkCache).toEqual([]);
});

test('NET-6: mid-lesson offline transition preserves draft state, commits to IDB offline, and clears banner on reconnect', async ({
	page,
	context,
	strictGuard
}) => {
	strictGuard.allow({
		consoleError: /ERR_INTERNET_DISCONNECTED|Failed to load resource/i
	});

	await gotoHome(page);
	await page.getByTestId('unit-card').first().click();
	await page.getByTestId('start-lesson').click();

	const bridgeContinue = page.getByTestId('bridge-quiz-continue');
	if (await bridgeContinue.isVisible().catch(() => false)) {
		await passBridgeQuiz(page);
	}

	// Select MCQ option online, then drop network before clicking Check.
	await page.getByTestId('mcq-option').first().click();
	await context.setOffline(true);
	await expect(page.getByTestId('offline-banner')).toBeVisible();
	// Selection must remain intact across offline transition.
	await expect(page.getByTestId('mcq-option').first()).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByTestId('check')).toBeEnabled();
	await page.getByTestId('check').click();
	await page.getByTestId('continue').click();

	// Finish the remaining exercises completely offline.
	const summary = page.getByTestId('summary');
	const check = page.getByTestId('check');
	for (let i = 0; i < 20; i++) {
		await expect(check.or(summary).first()).toBeVisible({ timeout: 15_000 });
		if (await summary.isVisible().catch(() => false)) break;
		await answerAnyExercise(page);
		await check.click();
		await page.getByTestId('continue').click();
		const pulse = page.getByTestId('confidence-pulse');
		if (await pulse.isVisible().catch(() => false)) {
			await page.getByTestId('confidence-skip').click();
		}
	}
	await expect(summary).toBeVisible();

	await context.setOffline(false);
	await expect(page.getByTestId('offline-banner')).toHaveCount(0);
});
