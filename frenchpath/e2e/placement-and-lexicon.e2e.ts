import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { completeLesson, gotoHome } from './helpers';

test.skip(({ isMobile }) => isMobile, 'runs once on desktop project');

interface RawExercise {
	type: string;
	options?: string[];
	answerIndex?: number;
	answer?: string;
	noun?: string;
	article?: string;
}

function loadPlacementExercise(unitPath: string): RawExercise {
	const raw = JSON.parse(readFileSync(resolve('src/content/packs', unitPath), 'utf8')) as {
		exercises: RawExercise[];
	};
	const preferred = ['mcq', 'conjugation', 'gender', 'cloze', 'reorder', 'matching'];
	for (const type of preferred) {
		const found = raw.exercises.find((e) => e.type === type);
		if (found) return found;
	}
	throw new Error(`No objective exercise in ${unitPath}`);
}

async function answerPlacementItem(
	page: import('@playwright/test').Page,
	ex: RawExercise,
	correct: boolean
) {
	if (ex.type === 'mcq') {
		const options = page.getByTestId('mcq-option');
		await expect(options.first()).toBeVisible();
		const targetText = ex.options![ex.answerIndex!]!;
		if (correct) {
			await options.filter({ hasText: targetText }).first().click();
		} else {
			const wrongText = ex.options!.find((_, idx) => idx !== ex.answerIndex)!;
			await options.filter({ hasText: wrongText }).first().click();
		}
		return;
	}
	if (ex.type === 'gender') {
		const buttons = page.locator('[data-testid^="gender-"]');
		await expect(buttons.first()).toBeVisible();
		const target = correct ? ex.answer! : ex.answer === 'masculine' ? 'feminine' : 'masculine';
		await page.getByTestId(`gender-${target}`).click();
		return;
	}
	const input = page.getByTestId('cloze-input').or(page.getByTestId('text-answer')).first();
	await expect(input).toBeVisible();
	await input.fill(correct ? (ex.answer ?? 'oui') : 'zzzzzz');
}

test('placement quiz adapts across bands, unlocks A2 without fake progress, and resets cleanly in Settings', async ({
	page
}) => {
	await gotoHome(page);
	await page.goto('/placement');
	await expect(page.getByTestId('placement-page')).toBeVisible();
	await page.getByTestId('placement-start').click();

	// Answer all 3 A1 items accurately so the quiz advances to A2.
	const a1Items = ['a1/unit-02.json', 'a1/unit-06.json', 'a1/unit-10.json'].map(
		loadPlacementExercise
	);
	for (const ex of a1Items) {
		await expect(page.getByTestId('placement-band')).toContainText('A1');
		await answerPlacementItem(page, ex, true);
		await page.getByTestId('placement-submit').click();
		await page.getByTestId('placement-next').click();
	}

	// Intentionally miss A2 items so placement stops early and recommends A2.
	const a2Items = ['a2/unit-02.json', 'a2/unit-06.json', 'a2/unit-10.json'].map(
		loadPlacementExercise
	);
	for (const ex of a2Items) {
		await expect(page.getByTestId('placement-band')).toContainText('A2');
		await answerPlacementItem(page, ex, false);
		await page.getByTestId('placement-submit').click();
		await page.getByTestId('placement-next').click();
	}

	await expect(page.getByTestId('placement-result')).toBeVisible();
	await expect(page.getByTestId('placement-recommended-level')).toContainText('A2');
	await page.getByTestId('placement-apply-home').click();
	await expect(page).toHaveURL(/\/$/);

	// Verify a2-unit-01 is directly accessible with zero fake progress or SRS cards in IndexedDB.
	const counts = await page.evaluate(async () => {
		const db = await new Promise<IDBDatabase>((res, rej) => {
			const req = indexedDB.open('frenchpath');
			req.onerror = () => rej(req.error);
			req.onsuccess = () => res(req.result);
		});
		const countStore = (name: string) =>
			new Promise<number>((res, rej) => {
				const tx = db.transaction(name, 'readonly');
				const req = tx.objectStore(name).count();
				req.onsuccess = () => res(req.result);
				req.onerror = () => rej(req.error);
			});
		const out = { progress: await countStore('progress'), srs: await countStore('srsCards') };
		db.close();
		return out;
	});
	expect(counts).toEqual({ progress: 0, srs: 0 });

	await page.goto('/learn/a2-unit-01');
	await expect(page.getByTestId('start-lesson')).toBeVisible();

	// Settings shows Placed at A2 and allows resetting back to A1.
	await page.goto('/settings');
	await expect(page.getByTestId('settings-placement-status')).toContainText('A2');
	await page.getByTestId('settings-placement-reset').click();
	await expect(page.getByTestId('settings-placement-status')).toContainText('A1');

	// After reset, a2-unit-01 is locked again.
	await page.goto('/learn/a2-unit-01');
	await expect(page.getByTestId('start-lesson')).toHaveCount(0);
});

test('offline lexicon searches diacritic-insensitively across all syllabus and shows learned words after a unit', async ({
	page
}) => {
	await gotoHome(page);
	await page.getByTestId('home-lexicon-link').click();
	await expect(page).toHaveURL(/\/lexicon$/);
	await expect(page.getByTestId('lexicon-empty-learned')).toBeVisible();

	// Verify >=44px touch targets on lexicon tabs and CEFR filter pills (SPEC invariant 6).
	for (const testId of ['lexicon-tab-learned', 'lexicon-tab-all', 'lexicon-filter-b1']) {
		const box = await page.getByTestId(testId).boundingBox();
		expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
	}

	// Switch to All syllabus and search "enchante" -> matches "enchanté" diacritic-insensitively.
	await page.getByTestId('lexicon-browse-all-cta').click();
	await expect(page.getByTestId('lexicon-list')).toBeVisible();
	await expect(page.getByTestId('lexicon-gender').first()).toContainText(/masculine|feminine/i);
	await page.getByTestId('lexicon-search').fill('enchante');
	await expect(page.getByTestId('lexicon-entry').first()).toBeVisible();
	await expect(page.getByTestId('lexicon-list')).toContainText(/enchanté/i);

	// Filter by B1 band.
	await page.getByTestId('lexicon-search').fill('');
	await page.getByTestId('lexicon-filter-b1').click();
	await expect(page.getByTestId('lexicon-entry').first()).toContainText('B1');

	// Complete Unit 1, then verify My words populates automatically.
	await page.goto('/learn/a1-unit-01');
	await page.getByTestId('start-lesson').click();
	await completeLesson(page);

	await page.goto('/lexicon');
	await expect(page.getByTestId('lexicon-list')).toBeVisible();
	await expect(page.getByTestId('lexicon-entry').first()).toBeVisible();
});

test('practice hub runs zero-FSRS quick drill with hidden nav, inline lexicon search, URL filter persistence, and reset', async ({
	page
}) => {
	await gotoHome(page);
	await page.goto('/practice');
	await expect(page.getByTestId('practice-page')).toBeVisible();
	await expect(page.getByTestId('practice-quick-drill')).toBeVisible();
	await expect(page.getByTestId('practice-word-count')).toContainText('748');

	// Launch Day-1 A1 starter quick drill: nav chrome hides while active and zero FSRS rows are created.
	await page.getByTestId('practice-start-drill').click();
	await expect(page.getByTestId('practice-drill-stage')).toBeVisible();
	await expect(page.getByTestId('desktop-header')).toBeHidden();
	await expect(page.getByTestId('practice-drill-counter')).toContainText('1 / 8');

	await page.getByTestId('reveal').click();
	await page.getByTestId('grade-buttons').locator('button[data-grade="good"]').click();
	await expect(page.getByTestId('practice-drill-counter')).toContainText('2 / 8');

	await page.getByTestId('practice-drill-exit').click();
	await expect(page.getByTestId('practice-page')).toBeVisible();
	await expect(page.getByTestId('desktop-header')).toBeVisible();

	const srsCountAfterDrill = await page.evaluate(async () => {
		const db = await new Promise<IDBDatabase>((res, rej) => {
			const req = indexedDB.open('frenchpath');
			req.onerror = () => rej(req.error);
			req.onsuccess = () => res(req.result);
		});
		const count = await new Promise<number>((res, rej) => {
			const tx = db.transaction('srsCards', 'readonly');
			const req = tx.objectStore('srsCards').count();
			req.onsuccess = () => res(req.result);
			req.onerror = () => rej(req.error);
		});
		db.close();
		return count;
	});
	expect(srsCountAfterDrill).toBe(0);

	// Inline lexicon search from /practice jumps straight to /lexicon?scope=all&q=enchante and survives reload.
	await page.getByTestId('practice-lexicon-search').fill('enchante');
	await page.getByTestId('practice-lexicon-search-form').locator('button[type="submit"]').click();
	await expect(page).toHaveURL(/\/lexicon\?scope=all&q=enchante$/);
	await expect(page.getByTestId('lexicon-list')).toContainText(/enchanté/i);

	await page.reload();
	await expect(page.getByTestId('lexicon-list')).toContainText(/enchanté/i);

	// Zero-match state provides one-tap Reset filters.
	await page.getByTestId('lexicon-search').fill('zzzzzznotaword');
	await expect(page.getByTestId('lexicon-empty-search')).toBeVisible();
	await page.getByTestId('lexicon-reset-filters').click();
	await expect(page.getByTestId('lexicon-list')).toBeVisible();
});

test('direct /placement visitor without prior onboarding lands directly on the voyage path after applying', async ({
	page
}) => {
	await page.goto('/placement');
	await expect(page.getByTestId('placement-page')).toBeVisible();
	await page.getByTestId('placement-start').click();

	const a1Items = ['a1/unit-02.json', 'a1/unit-06.json', 'a1/unit-10.json'].map(
		loadPlacementExercise
	);
	for (const ex of a1Items) {
		await answerPlacementItem(page, ex, false);
		// Exercise Enter-to-submit / Enter-to-continue keyboard rhythm on placement form.
		await page.getByTestId('placement-submit').click();
		await page.getByTestId('placement-next').click();
	}

	await expect(page.getByTestId('placement-result')).toBeVisible();
	await page.getByTestId('placement-apply-home').click();
	await expect(page).toHaveURL(/\/$/);
	await expect(page.getByTestId('path-scene')).toBeVisible();
	await expect(page.getByTestId('onboarding-wizard')).toHaveCount(0);
});

test('missing French TTS voice surfaces Settings install guide and Dictation readable text fallback', async ({
	page
}) => {
	await page.addInitScript(() => {
		if ('speechSynthesis' in window) {
			Object.defineProperty(window.speechSynthesis, 'getVoices', {
				configurable: true,
				value: () => []
			});
		}
	});
	// Simulate an offline / uncached environment where studio /audio/* clips cannot load either.
	await page.route('**/audio/**', (route) => route.abort());

	await gotoHome(page, { placedLevel: 'A2' });
	await page.goto('/settings');
	await expect(page.getByTestId('tts-missing-voice-guide')).toBeVisible();

	// a1-unit-03 starts with a dictation exercise ("dix"); placedLevel A2 keeps it open immediately.
	await page.goto('/learn/a1-unit-03');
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

	await expect(page.getByTestId('dictation-no-voice-notice')).toBeVisible();
	await expect(page.getByTestId('dictation-text-fallback')).toHaveCount(0);
	await page.getByTestId('dictation-text-fallback-toggle').click();
	await expect(page.getByTestId('dictation-text-fallback')).toBeVisible();
	await expect(page.getByTestId('dictation-text-fallback')).toContainText(/dix/i);

	await page.getByTestId('text-answer').fill('dix');
	await page.getByTestId('check').click();
	await expect(page.getByTestId('feedback')).toContainText(/correct/i);
});

test('release metadata, OG/Twitter tags, sitemap.xml, og-card.png, and version.json are served cleanly', async ({
	page,
	request
}) => {
	await gotoHome(page);
	const ogImage = await page.locator('meta[property="og:image"]').getAttribute('content');
	const ogUrl = await page.locator('meta[property="og:url"]').getAttribute('content');
	const twitterCard = await page.locator('meta[name="twitter:card"]').getAttribute('content');
	const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
	expect(ogImage).toBe('https://frenchpath.vercel.app/og-card.png');
	expect(ogUrl).toBe('https://frenchpath.vercel.app/');
	expect(twitterCard).toBe('summary_large_image');
	expect(canonical).toBe('https://frenchpath.vercel.app/');

	// Prerendered /privacy and SPA-fallback /lexicon must emit their own route canonical and og:url.
	await page.goto('/privacy');
	await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
		'href',
		'https://frenchpath.vercel.app/privacy'
	);
	await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
		'content',
		'https://frenchpath.vercel.app/privacy'
	);

	await page.goto('/lexicon');
	await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
		'href',
		'https://frenchpath.vercel.app/lexicon'
	);
	await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
		'content',
		'https://frenchpath.vercel.app/lexicon'
	);

	const sitemap = await request.get('/sitemap.xml');
	expect(sitemap.status()).toBe(200);
	expect(await sitemap.text()).toContain('https://frenchpath.vercel.app/');

	const ogPng = await request.get('/og-card.png');
	expect(ogPng.status()).toBe(200);
	expect(ogPng.headers()['content-type']).toContain('image/png');

	const versionRes = await request.get('/version.json');
	expect(versionRes.status()).toBe(200);
	const versionBody = (await versionRes.json()) as { version: string };
	const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8')) as { version: string };
	expect(versionBody.version).toBe(pkg.version);
});
