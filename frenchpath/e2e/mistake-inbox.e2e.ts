import { expect, test } from '@playwright/test';
import { gotoHome, passBridgeQuiz } from './helpers';

test('missed lesson exercises populate /practice Mistake Inbox and clear on clean retry', async ({
	page
}) => {
	await gotoHome(page);

	// Day 1: Mistake Inbox starts empty on /practice.
	await page.goto('/practice');
	await expect(page.getByTestId('practice-mistake-inbox')).toBeVisible();
	await expect(page.getByTestId('practice-start-mistakes')).toHaveCount(0);

	// Deliberately miss a1-unit-01's first MCQ exercise (answerIndex 0 = Bonjour; pick index 1).
	await page.goto('/learn/a1-unit-01');
	await page.getByTestId('start-lesson').click();
	const bridgeContinue = page.getByTestId('bridge-quiz-continue');
	if (await bridgeContinue.isVisible().catch(() => false)) {
		await passBridgeQuiz(page);
	}
	await page.locator('[data-testid="mcq-option"][data-option-index="1"]').click();
	await page.getByTestId('check').click();
	await expect(page.getByTestId('feedback')).toBeVisible();

	// Wait for the non-blocking mistake write to commit before hard-navigating to /practice.
	await expect
		.poll(() =>
			page.evaluate(async () => {
				const db = await new Promise<IDBDatabase>((resolve, reject) => {
					const req = indexedDB.open('frenchpath');
					req.onerror = () => reject(req.error);
					req.onsuccess = () => resolve(req.result);
				});
				return new Promise<number>((resolve, reject) => {
					const tx = db.transaction('mistakes', 'readonly');
					const count = tx.objectStore('mistakes').count();
					count.onsuccess = () => {
						db.close();
						resolve(count.result);
					};
					count.onerror = () => reject(count.error);
				});
			})
		)
		.toBe(1);

	// Leave lesson cleanly via /practice (confirm exit guard if shown).
	await page.goto('/practice');
	const confirmExit = page.getByTestId('exit-confirm');
	if (await confirmExit.isVisible().catch(() => false)) {
		await confirmExit.click();
	}

	await expect(page.getByTestId('practice-mistake-count')).toContainText('1');
	await page.getByTestId('practice-start-mistakes').click();
	await expect(page.getByTestId('practice-mistakes-stage')).toBeVisible();

	// Shell nav must stay hidden during an active mistake retry round.
	await expect(page.locator('nav.fp-mobile-nav')).toHaveCount(0);
	await expect(page.getByTestId('desktop-header')).toHaveCount(0);

	// Answer cleanly (index 0) to resolve the mistake.
	await page.locator('[data-testid="mcq-option"][data-option-index="0"]').click();
	await page.getByTestId('practice-mistakes-check').click();
	await expect(page.getByTestId('practice-mistakes-feedback')).toContainText(/correct/i);
	await page.getByTestId('practice-mistakes-continue').click();

	await expect(page.getByTestId('practice-mistakes-done')).toBeVisible();
	await page.getByTestId('practice-mistakes-return').click();
	await expect(page.getByTestId('practice-start-mistakes')).toHaveCount(0);
});
