import { test, expect } from '@playwright/test';
import { gotoHome, completeLesson, reviewUntilDone } from './helpers';

test('weekly postcard shows reviews and shares via download fallback', async ({ page }) => {
	await gotoHome(page);
	await page.getByTestId('unit-card').first().click();
	await page.getByTestId('start-lesson').click();
	await completeLesson(page);
	await page.goto('/review');
	await reviewUntilDone(page);

	// Disable Web Share so desktop Chromium exercises the PNG download fallback
	// deterministically (Windows exposes navigator.share on secure localhost).
	await page.addInitScript(() => {
		Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
	});
	await page.goto('/progress');
	const card = page.getByTestId('weekly-postcard');
	await expect(card).toBeVisible();
	await expect(card).not.toContainText(/fresh week/i);
	const reviews = await card.locator('dd').first().innerText();
	expect(Number(reviews)).toBeGreaterThanOrEqual(1);
	const download = page.waitForEvent('download');
	await page.getByTestId('share-postcard').click();
	expect((await download).suggestedFilename()).toBe('frenchpath-week.png');
});
