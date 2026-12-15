import { test, expect, type Page } from '@playwright/test';
import {
	answerAnyExercise,
	completeLesson,
	gotoHome,
	passBridgeQuiz,
	reviewUntilDone,
	seedUnlockedCheckpoint
} from './helpers';

async function readIdbSnapshot(page: Page) {
	return page.evaluate(async () => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const req = indexedDB.open('frenchpath', 2);
			req.onerror = () => reject(req.error);
			req.onsuccess = () => resolve(req.result);
		});
		const readAll = <T>(store: string) =>
			new Promise<T[]>((resolve, reject) => {
				const req = db.transaction(store, 'readonly').objectStore(store).getAll();
				req.onsuccess = () => resolve(req.result as T[]);
				req.onerror = () => reject(req.error);
			});
		const [progress, srsCards, reviewLog, stats, assessments, settings] = await Promise.all([
			readAll<{ lessonId: string; status: string }>('progress'),
			readAll<{ cardId: string; due: Date }>('srsCards'),
			readAll<{ cardId: string }>('reviewLog'),
			readAll<{ date: string; xp: number }>('stats'),
			readAll<{ assessmentId: string; refId: string; xpAwarded: number }>('assessments'),
			new Promise<Record<string, unknown> | undefined>((resolve, reject) => {
				const req = db.transaction('settings', 'readonly').objectStore('settings').get('app');
				req.onsuccess = () => resolve(req.result as Record<string, unknown> | undefined);
				req.onerror = () => reject(req.error);
			})
		]);
		db.close();
		return {
			completedLessons: progress.filter((p) => p.status === 'completed').length,
			srsCount: srsCards.length,
			reviewLogCount: reviewLog.length,
			totalXp: stats.reduce((s, d) => s + (d.xp ?? 0), 0),
			assessments,
			confidenceCount: Array.isArray(settings?.confidenceSnapshots)
				? settings.confidenceSnapshots.length
				: 0
		};
	});
}

test('direct-URL privilege escalation is blocked on locked units, checkpoints, and mock exams', async ({
	page
}) => {
	await gotoHome(page);

	for (const route of [
		'/learn/a2-unit-01',
		'/checkpoint/g1',
		'/checkpoint/mB1',
		'/exam/delf-a2',
		'/exam/delf-b1',
		'/exam/delf-b2',
		'/exam/dalf-c1'
	]) {
		await page.goto(route);
		await expect(page.getByTestId('locked'), `${route} should render locked state`).toBeVisible({
			timeout: 15_000
		});
		await expect(page.getByTestId('start-lesson')).toHaveCount(0);
		await expect(page.getByTestId('checkpoint-start')).toHaveCount(0);
		await expect(page.getByTestId('start-exam')).toHaveCount(0);
	}
});

test('checkpoint 24h failure cooldown persists across reload via direct URL', async ({ page }) => {
	await gotoHome(page);
	await seedUnlockedCheckpoint(page, 'g1');
	await page.evaluate(async () => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const req = indexedDB.open('frenchpath', 2);
			req.onerror = () => reject(req.error);
			req.onsuccess = () => resolve(req.result);
		});
		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction('assessments', 'readwrite');
			tx.objectStore('assessments').put({
				assessmentId: 'checkpoint:g1',
				kind: 'unit_checkpoint',
				refId: 'g1',
				score: 30,
				xpAwarded: 0,
				completedAt: Date.now(),
				lastFailedAt: Date.now()
			});
			tx.oncomplete = () => {
				db.close();
				resolve();
			};
			tx.onerror = () => reject(tx.error);
		});
	});

	await page.goto('/checkpoint/g1');
	await expect(page.getByTestId('checkpoint-cooldown')).toBeVisible();
	await page.reload();
	await expect(page.getByTestId('checkpoint-cooldown')).toBeVisible();
	await expect(page.getByTestId('checkpoint-start')).toHaveCount(0);
});

test('VoyageMap city switching, collapsed locked legs, and freeze/beta explanations work', async ({
	page
}) => {
	await gotoHome(page);

	// Future legs in Marseille start collapsed while Leg 1 (Units 1-3) is open.
	const legGroups = page.getByTestId('voyage-leg-group');
	await expect(legGroups.first()).toHaveAttribute('open', '');
	await expect(legGroups.nth(1)).not.toHaveAttribute('open', '');

	// Freeze and Beta pills reveal calm inline explanations on toggle.
	await page.getByTestId('freezes-badge').click();
	await expect(page.getByTestId('freeze-info-banner')).toBeVisible();
	await page.getByTestId('beta-info-trigger').click();
	await expect(page.getByTestId('beta-info-banner')).toBeVisible();

	// Tapping Lyon switches the unit list below while keeping the top hero CTA on Marseille.
	await expect(page.getByTestId('voyage-next')).toHaveAttribute('href', /\/learn\/a1-unit-01$/);
	await page.getByTestId('voyage-city-A2').click();
	await expect(page.getByTestId('voyage-city-locked-note')).toBeVisible();
	await expect(page.getByTestId('voyage-return-active')).toBeVisible();
	await expect(page.getByTestId('voyage-next')).toHaveAttribute('href', /\/learn\/a1-unit-01$/);

	await page.getByTestId('voyage-return-active').click();
	await expect(page.getByTestId('voyage-city-locked-note')).toHaveCount(0);
});

test('1-4 MCQ shortcuts, FrenchAccentBar, inline Confidence Pulse skip, and tricky-words drill preserve DB integrity', async ({
	page
}) => {
	test.setTimeout(90_000);
	const externalRequests: string[] = [];
	page.on('request', (req) => {
		const url = req.url();
		if (
			/^https?:\/\//.test(url) &&
			!url.startsWith('http://localhost') &&
			!url.startsWith('http://127.0.0.1')
		) {
			externalRequests.push(url);
		}
	});

	await gotoHome(page);
	await page.getByTestId('unit-card').first().click();
	await page.getByTestId('start-lesson').click();

	const bridgeContinue = page.getByTestId('bridge-quiz-continue');
	if (await bridgeContinue.isVisible().catch(() => false)) {
		await passBridgeQuiz(page);
	}

	// Exercise 1 on a1-unit-01 is MCQ: pressing "1" selects option 1 without auto-submitting.
	await expect(page.getByTestId('mcq-option').first()).toBeVisible();
	await page.keyboard.press('1');
	await expect(page.getByTestId('mcq-option').first()).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByTestId('feedback')).toHaveCount(0);
	await expect(page.getByTestId('check')).toBeEnabled();

	// Walk through the rest of the lesson, checking FrenchAccentBar on the first French text input
	// and skipping the inline Confidence Pulse at midpoint.
	let accentChecked = false;
	let confidenceSkipped = false;
	const summary = page.getByTestId('summary');
	const check = page.getByTestId('check');
	for (let step = 0; step < 30; step++) {
		if (await summary.isVisible().catch(() => false)) break;

		const accentBar = page.getByTestId('french-accent-bar');
		if (!accentChecked && (await accentBar.isVisible().catch(() => false))) {
			const input = page
				.locator('[data-testid="cloze-input"], [data-testid="text-answer"]')
				.first();
			await input.fill('caf');
			await accentBar.getByTestId('accent-key').first().click();
			await expect(input).toHaveValue('café');
			accentChecked = true;
		} else if (step > 0) {
			await answerAnyExercise(page);
		}

		await check.click();
		await page.getByTestId('continue').click();

		const pulse = page.getByTestId('confidence-pulse');
		if (await pulse.isVisible().catch(() => false)) {
			await page.getByTestId('confidence-skip').click();
			confidenceSkipped = true;
		}
		await expect(check.or(summary).first()).toBeVisible();
	}

	await expect(summary).toBeVisible();
	expect(accentChecked).toBe(true);
	expect(confidenceSkipped).toBe(true);

	const afterLesson = await readIdbSnapshot(page);
	expect(afterLesson.completedLessons).toBe(1);
	expect(afterLesson.srsCount).toBeGreaterThan(0);
	expect(afterLesson.confidenceCount).toBe(0);

	// Review all due cards, then launch the unscheduled tricky-words practice drill.
	await page.goto('/review');
	await reviewUntilDone(page);

	const beforePractice = await readIdbSnapshot(page);
	await page.goto('/review');
	await expect(page.getByTestId('no-reviews')).toBeVisible();
	await page.getByTestId('review-practice-tricky').click();
	await expect(page.getByTestId('review-practice-banner')).toBeVisible();
	await reviewUntilDone(page);

	const afterPractice = await readIdbSnapshot(page);
	expect(afterPractice.totalXp).toBe(beforePractice.totalXp);
	expect(afterPractice.reviewLogCount).toBe(beforePractice.reviewLogCount);

	// Verify /progress reflects real DB state, DELF/DALF mock labels, and Passport Stamps.
	await page.evaluate(async () => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const req = indexedDB.open('frenchpath', 2);
			req.onerror = () => reject(req.error);
			req.onsuccess = () => resolve(req.result);
		});
		const now = Date.now();
		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction('assessments', 'readwrite');
			const store = tx.objectStore('assessments');
			store.put({
				assessmentId: 'delf_mock:b1',
				kind: 'delf_mock',
				refId: 'delf-b1',
				score: 78,
				xpAwarded: 150,
				completedAt: now - 3000
			});
			store.put({
				assessmentId: 'delf_mock:b2',
				kind: 'delf_mock',
				refId: 'delf-b2',
				score: 82,
				xpAwarded: 150,
				completedAt: now - 2000
			});
			store.put({
				assessmentId: 'dalf_mock:c1',
				kind: 'delf_mock',
				refId: 'dalf-c1',
				score: 86,
				xpAwarded: 150,
				completedAt: now - 1000
			});
			tx.oncomplete = () => {
				db.close();
				resolve();
			};
			tx.onerror = () => reject(tx.error);
		});
	});

	await page.goto('/progress');
	const history = page.getByTestId('assessment-history');
	await expect(history).toContainText('DELF B1 mock');
	await expect(history).toContainText('DELF B2 mock');
	await expect(history).toContainText('DALF C1 mock');

	const stamps = page.getByTestId('passport-stamps');
	await expect(stamps).toBeVisible();
	await expect(stamps.locator('[data-stamp-id="first_step"]')).toHaveAttribute(
		'data-earned',
		'true'
	);
	await expect(stamps.locator('[data-stamp-id="delf_b1"]')).toHaveAttribute('data-earned', 'true');
	await expect(stamps.locator('[data-stamp-id="dalf_c1"]')).toHaveAttribute('data-earned', 'true');
	await expect(stamps.locator('[data-stamp-id="city_paris"]')).toHaveAttribute(
		'data-earned',
		'false'
	);

	expect(externalRequests).toEqual([]);
});

test('no silent failures on update check 500, invalid sync file, mic denial, and denied notifications', async ({
	page
}) => {
	await page.addInitScript(() => {
		if (navigator.mediaDevices) {
			navigator.mediaDevices.getUserMedia = async () => {
				throw new DOMException('Permission denied', 'NotAllowedError');
			};
		}
		Object.defineProperty(window, 'Notification', {
			configurable: true,
			value: {
				permission: 'denied',
				requestPermission: async () => 'denied'
			}
		});
	});

	await gotoHome(page);

	// Mic denial in RecordCompare surfaces an accessible alert instead of failing silently.
	await page.getByTestId('unit-card').first().click();
	await page.getByRole('button', { name: 'Record yourself' }).first().click();
	await expect(page.getByTestId('record-mic-error')).toBeVisible();

	// Update check HTTP 500 surfaces localized error (never falsely "latest version").
	await page.route('**/version.json', (route) =>
		route.fulfill({ status: 500, body: 'server error' })
	);
	await page.goto('/settings');
	await page.getByTestId('update-check-toggle').check();
	await page.getByTestId('update-check-now').click();
	await expect(page.getByTestId('updates-status')).toContainText(/could not check/i);

	// Update check HTTP 200 with newer version surfaces the pinned releases URL (ignoring any untrusted URL).
	await page.unroute('**/version.json');
	await page.route('**/version.json', (route) =>
		route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				version: '99.0.0',
				downloadUrl: 'javascript:alert(1)'
			})
		})
	);
	await page.getByTestId('update-check-now').click();
	await expect(page.getByTestId('updates-status')).toContainText('99.0.0');
	await expect(page.getByTestId('updates-status').locator('a')).toHaveAttribute(
		'href',
		'https://github.com/Trishit-Pal/IndeFrancias/releases/latest'
	);

	// Non-sync JSON upload rejects with a clear message.
	await page.getByTestId('sync-passphrase').fill('correct-horse-battery');
	await page.getByTestId('sync-import').setInputFiles({
		name: 'plain.json',
		mimeType: 'application/json',
		buffer: Buffer.from(JSON.stringify({ hello: 'world' }))
	});
	await expect(page.getByTestId('settings-message')).toContainText(/not a frenchpath sync file/i);

	// Denied notifications surface a clear hint when testing notifications.
	await page.getByTestId('test-notification').click();
	await expect(page.getByTestId('settings-message')).toContainText(/browser settings/i);
});

test('Wave 2 UI/UX: 3-step onboarding, SPA next-lesson, nav due badge, interactive L Atelier charts, and Settings ergonomics', async ({
	page,
	isMobile
}) => {
	// 1. Fresh onboarding uses 3 steps.
	await page.goto('/');
	const wizard = page.getByTestId('onboarding-wizard');
	await expect(wizard).toBeVisible({ timeout: 15_000 });
	await expect(wizard.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '3');

	// Seed onboarded home and check merged companion card + vocab deck toggle + SPA Next Lesson.
	await gotoHome(page);
	await expect(page.getByTestId('home-companion-card')).toBeVisible();

	await page.getByTestId('unit-card').first().click();
	await expect(page.getByTestId('start-lesson')).toBeVisible({ timeout: 15_000 });
	const vocabToggle = page.getByTestId('vocab-toggle');
	if (await vocabToggle.isVisible().catch(() => false)) {
		await expect(vocabToggle).toHaveAttribute('aria-expanded', 'false');
		await vocabToggle.click();
		await expect(vocabToggle).toHaveAttribute('aria-expanded', 'true');
	}

	await page.getByTestId('start-lesson').click();
	await completeLesson(page);

	// Mark window to prove Next Lesson navigates via SPA (no full browser reload).
	await page.evaluate(() => {
		(window as unknown as { __fpSpaAlive?: boolean }).__fpSpaAlive = true;
	});
	await page.getByTestId('next-lesson').click();
	await expect(page).toHaveURL(/\/learn\/a1-unit-02/);
	await expect(page.getByTestId('start-lesson')).toBeVisible({ timeout: 15_000 });
	const spaAlive = await page.evaluate(
		() => (window as unknown as { __fpSpaAlive?: boolean }).__fpSpaAlive === true
	);
	expect(spaAlive).toBe(true);

	// 2. Live Review due badge appears in nav reflecting newly seeded SRS cards.
	await page.goto('/progress');
	const badge = isMobile
		? page.getByTestId('nav-review-badge-mobile')
		: page.getByTestId('nav-review-badge');
	await expect(badge).toBeVisible();
	expect(Number((await badge.textContent())?.replace('+', ''))).toBeGreaterThan(0);

	// 3. L'Atelier localized heatmap heading + interactive cell readout + XP bar readout.
	await expect(page.getByTestId('heatmap-title')).toHaveText('Activity · 12 weeks');
	const lastCell = page.getByTestId('heatmap-cell').last();
	await lastCell.click();
	await expect(lastCell).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByTestId('heatmap-readout')).toContainText('XP');

	const xpBar = page.getByTestId('xp-chart').locator('button').last();
	await xpBar.click();
	await expect(xpBar).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByTestId('xp-bar-readout')).toContainText('XP');

	// 4. Settings passphrase visibility toggle and voice preview button.
	await page.goto('/settings');
	const passInput = page.getByTestId('sync-passphrase');
	const passToggle = page.getByTestId('sync-passphrase-toggle');
	await expect(passInput).toHaveAttribute('type', 'password');
	await expect(passToggle).toHaveAttribute('aria-pressed', 'false');
	await passToggle.click();
	await expect(passInput).toHaveAttribute('type', 'text');
	await expect(passToggle).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByTestId('tts-preview')).toBeVisible();
});
