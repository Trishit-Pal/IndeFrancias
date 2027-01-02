import { test, expect } from '@playwright/test';
import { gotoHome, completeLesson } from './helpers';

test('TTS speed setting persists after reload', async ({ page }) => {
	await gotoHome(page);
	await page.goto('/settings');
	const speed = page.getByTestId('tts-speed-slider');
	await expect(speed).toBeVisible();
	await speed.fill('1.25');
	await page.reload();
	await expect(speed).toHaveValue('1.25');
});

test('shadowing toggle reveals synced transcript on a dictation exercise', async ({ page }) => {
	// Force fallback to Web Speech so this test deterministically exercises the
	// Chrome speechSynthesis.cancel() -> onend loop-restart regression.
	await page.route('**/audio/**', (route) => route.abort());
	await page.addInitScript(() => {
		// Minimal speechSynthesis stub mimicking Chrome: cancel() fires the
		// active utterance's onend (the loop-restart regression trigger).
		let active: SpeechSynthesisUtterance | null = null;
		const stub = {
			getVoices: () => [],
			addEventListener: () => {},
			removeEventListener: () => {},
			speak: (u: SpeechSynthesisUtterance) => {
				active = u;
			},
			cancel: () => {
				const u = active;
				active = null;
				if (u?.onend) queueMicrotask(() => u.onend?.(new Event('end') as SpeechSynthesisEvent));
			}
		};
		Object.defineProperty(window, 'speechSynthesis', { value: stub });
	});

	await gotoHome(page);
	// a1-unit-03's first exercise is a dictation exercise; units 1-2 must be
	// completed first to unlock it.
	for (const unitId of ['a1-unit-01', 'a1-unit-02']) {
		await page.locator(`a[href*="/learn/${unitId}"]`).first().click();
		await page.getByTestId('start-lesson').click();
		await completeLesson(page);
		await page.getByRole('link', { name: /Back to path|रास्ते|Home/i }).click();
	}

	await page.locator('a[href*="/learn/a1-unit-03"]').first().click();
	await page.getByTestId('start-lesson').click();

	const bridgeContinue = page.getByTestId('bridge-quiz-continue');
	if (await bridgeContinue.isVisible().catch(() => false)) {
		const options = page.getByTestId('bridge-quiz-option');
		const count = await options.count();
		for (let i = 0; i < count; i++) {
			await options.nth(i).click();
			if (await bridgeContinue.isEnabled().catch(() => false)) break;
		}
		await bridgeContinue.click();
	}

	const shadowToggle = page.getByTestId('shadow-toggle');
	await expect(shadowToggle).toBeVisible();
	await expect(page.getByTestId('shadow-transcript')).toHaveCount(0);
	// Icon-only button: the accessible name lives in aria-label, not text.
	const outerLabel = await shadowToggle.getAttribute('aria-label');
	expect(outerLabel).toBeTruthy();

	await shadowToggle.click();

	await expect(page.getByTestId('shadow-transcript')).toBeVisible();
	await expect(page.getByTestId('shadow-word')).toHaveCount(1); // audioText is "dix"

	// Regression guard: the outer reveal-toggle describes panel visibility, not
	// playback, so its label must stay fixed even while ShadowingPlayer
	// auto-plays and its own inner button reads "stop".
	await expect(shadowToggle).toHaveAttribute('aria-label', outerLabel ?? '');
	await expect(shadowToggle).toHaveAttribute('aria-pressed', 'true');

	// Regression (M2.6 review): stopping while loop is armed must stay stopped —
	// Chrome fires onend on cancel(), which used to restart playback.
	await page.getByTestId('shadow-loop').click();
	const playBtn = page.getByTestId('shadow-play');
	await expect(playBtn).toHaveAttribute('aria-pressed', 'true'); // auto-plays on reveal
	await playBtn.click(); // stop
	await page.waitForTimeout(200); // let the cancel-triggered onend land
	await expect(playBtn).toHaveAttribute('aria-pressed', 'false');
	// Stopped = play button shows its "start" name; it must not duplicate the
	// toggle's name (screen readers would hear two identical buttons).
	await expect(playBtn).not.toHaveAttribute('aria-label', outerLabel ?? '');
});

test('studio audio pack downloads into Cache Storage, serves offline, and removes cleanly in Settings', async ({
	page
}) => {
	await gotoHome(page);
	await page.evaluate(() => navigator.serviceWorker.ready);
	await page.goto('/settings');

	const packs = page.getByTestId('offline-audio-packs');
	await expect(packs).toBeVisible();
	await expect(page.getByTestId('tts-voice-select')).toHaveValue('studio:f');

	// Download the compact EXAMS pack (20 clips) into unified frenchpath-audio Cache Storage.
	await page.getByTestId('audio-pack-download-EXAMS').click();
	await expect(page.getByTestId('audio-pack-ready-EXAMS')).toBeVisible({ timeout: 30_000 });

	const { cachedCount, firstClipPath, swControlled } = await page.evaluate(async () => {
		const cache = await caches.open('frenchpath-audio');
		const keys = await cache.keys();
		return {
			cachedCount: keys.length,
			firstClipPath: keys[0] ? new URL(keys[0].url).pathname : null,
			swControlled: Boolean(navigator.serviceWorker?.controller)
		};
	});
	expect(cachedCount).toBeGreaterThanOrEqual(20);
	expect(firstClipPath).toMatch(/^\/audio\/f_[a-f0-9]{16}\.mp3$/);
	expect(swControlled).toBe(true);

	// Airplane-Mode verification: Workbox's /audio/ CacheFirst route serves the downloaded clip offline.
	await page.context().setOffline(true);
	try {
		const offlineAudio = await page.evaluate(async (clipPath) => {
			const res = await fetch(clipPath!);
			const buf = await res.arrayBuffer();
			return {
				ok: res.ok,
				contentType: res.headers.get('content-type') ?? '',
				bytes: buf.byteLength
			};
		}, firstClipPath);
		expect(offlineAudio.ok).toBe(true);
		expect(offlineAudio.contentType.toLowerCase()).toContain('audio');
		expect(offlineAudio.bytes).toBeGreaterThan(0);
	} finally {
		await page.context().setOffline(false);
	}

	// Remove cleanly and confirm the Download action returns.
	await page.getByTestId('audio-pack-remove-EXAMS').click();
	await expect(page.getByTestId('audio-pack-download-EXAMS')).toBeVisible({ timeout: 15_000 });
});
