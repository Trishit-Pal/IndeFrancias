import { test, expect } from '@playwright/test';
import { completeLesson, gotoHome, seedUnlockedExam } from './helpers';

test.skip(({ isMobile }) => isMobile, 'runs once on desktop project');

test('completed lesson records active study minutes, keeps XpWeekChart 100% bars inside bounds, and renders analytics cards', async ({
	page
}) => {
	await gotoHome(page);
	await page.getByTestId('unit-card').first().click();
	await page.getByTestId('start-lesson').click();
	await completeLesson(page);

	await page.goto('/progress');
	await expect(page.getByTestId('xp-chart')).toBeVisible();
	await expect(page.getByTestId('review-forecast-chart')).toBeVisible();
	await expect(page.getByTestId('memory-health')).toBeVisible();
	await expect(page.getByTestId('cefr-mastery')).toBeVisible();

	// Verify XpWeekChart bars and labels remain strictly inside the chart box even when max day is 100%.
	const chartBox = await page.getByTestId('xp-chart').boundingBox();
	expect(chartBox).not.toBeNull();
	const barCols = page.locator('[data-testid="xp-chart"] button');
	const count = await barCols.count();
	expect(count).toBe(7);
	for (let i = 0; i < count; i++) {
		const box = await barCols.nth(i).boundingBox();
		expect(box).not.toBeNull();
		expect(box!.y).toBeGreaterThanOrEqual(chartBox!.y - 2);
		expect(box!.y + box!.height).toBeLessThanOrEqual(chartBox!.y + chartBox!.height + 2);
	}

	// Verify DailyStats.minutes was recorded in IndexedDB.
	const todayMinutes = await page.evaluate(async () => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const req = indexedDB.open('frenchpath');
			req.onerror = () => reject(req.error);
			req.onsuccess = () => resolve(req.result);
		});
		const rows = await new Promise<{ minutes: number }[]>((resolve, reject) => {
			const tx = db.transaction('stats', 'readonly');
			const req = tx.objectStore('stats').getAll();
			req.onsuccess = () => {
				db.close();
				resolve(req.result as { minutes: number }[]);
			};
			req.onerror = () => reject(req.error);
		});
		return rows.reduce((sum, r) => sum + r.minutes, 0);
	});
	expect(todayMinutes).toBeGreaterThan(0);
});

test('DELF mock exam persists 4-épreuve skillScores and displays breakdown on /progress without streak credit on failure', async ({
	page
}) => {
	await seedUnlockedExam(page, 'A2');

	await page.goto('/exam/delf-a2');
	await page.getByTestId('start-exam').click();

	const examResult = page.getByTestId('exam-result');
	const examCheck = page.getByTestId('exam-check');
	const submitSection = page.getByTestId('exam-submit-section');

	for (let i = 0; i < 25; i++) {
		await expect(examResult.or(examCheck).or(submitSection).first()).toBeVisible();
		if (await examResult.isVisible().catch(() => false)) break;

		if (await submitSection.count()) {
			// Leave rubric unchecked so the exam fails and we can verify streak stays 0.
			await submitSection.click();
			continue;
		}
		const text = page.getByTestId('text-answer');
		const cloze = page.getByTestId('cloze-input');
		const mcq = page.getByTestId('mcq-option');
		const readingQ = page.getByTestId('reading-question');
		await expect(text.or(cloze).or(mcq).or(readingQ).first()).toBeVisible();
		if (await text.count()) await text.first().fill('x');
		else if (await cloze.count()) await cloze.fill('x');
		else if (await readingQ.count()) {
			const total = await readingQ.count();
			for (let q = 0; q < total; q++) {
				await readingQ.nth(q).getByTestId('reading-option').first().click();
			}
		} else await mcq.first().click();

		await examCheck.click();
		await page.getByTestId('exam-continue').click();
	}

	await expect(examResult).toBeVisible();
	await expect(examResult).toHaveAttribute('data-saved', 'true');
	await page.goto('/progress');
	await expect(page.getByTestId('assessment-history')).toBeVisible();
	await expect(page.getByTestId('exam-skill-breakdown').first()).toBeVisible();
	expect(await page.locator('[data-testid="exam-skill-breakdown"] li').count()).toBe(4);

	// Failed mock exam must not credit the daily streak.
	const streakCount = await page.evaluate(async () => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const req = indexedDB.open('frenchpath');
			req.onerror = () => reject(req.error);
			req.onsuccess = () => resolve(req.result);
		});
		return new Promise<number>((resolve, reject) => {
			const tx = db.transaction('streak', 'readonly');
			const req = tx.objectStore('streak').get('streak');
			req.onsuccess = () => {
				db.close();
				resolve((req.result as { currentStreak?: number } | undefined)?.currentStreak ?? 0);
			};
			req.onerror = () => reject(req.error);
		});
	});
	expect(streakCount).toBe(0);
});

test('dark theme mirrors to localStorage and boots synchronously via /theme-init.js with zero CSP violations', async ({
	page
}) => {
	const cspViolations: string[] = [];
	page.on('console', (msg) => {
		if (msg.type() === 'error' && /content security policy/i.test(msg.text())) {
			cspViolations.push(msg.text());
		}
	});

	await gotoHome(page);
	await page.goto('/settings');
	await page.getByTestId('theme-select').selectOption('dark');
	await expect(page.locator('html')).toHaveClass(/\bdark\b/);

	const mirrored = await page.evaluate(() => localStorage.getItem('frenchpath:theme'));
	expect(mirrored).toBe('dark');

	// Reload and verify theme-init.js applied `dark` immediately without CSP errors.
	await page.reload();
	await expect(page.locator('html')).toHaveClass(/\bdark\b/);
	expect(cspViolations).toEqual([]);
});
