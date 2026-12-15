import { test, expect } from '@playwright/test';
import { gotoHome, completeLesson } from './helpers';

test('lesson summary shows XP and 7-day streak triggers dismissible celebration modal', async ({
	page
}) => {
	await gotoHome(page);
	await page.getByTestId('unit-card').first().click();
	await page.getByTestId('start-lesson').click();
	await completeLesson(page);
	await expect(page.getByTestId('summary')).toBeVisible();
	await expect(page.getByTestId('xp-awarded')).toBeVisible();

	// Seed an uncelebrated 7-day streak so CelebrationOverlay mounts unconditionally on Home.
	const today = new Date().toISOString().slice(0, 10);
	await page.evaluate(async (todayKey) => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const req = indexedDB.open('frenchpath', 2);
			req.onerror = () => reject(req.error);
			req.onsuccess = () => resolve(req.result);
		});
		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction(['streak', 'settings'], 'readwrite');
			tx.objectStore('streak').put({
				id: 'streak',
				currentStreak: 7,
				longestStreak: 7,
				lastActiveDate: todayKey,
				freezesAvailable: 2,
				freezesUsed: 0
			});
			const getSettings = tx.objectStore('settings').get('app');
			getSettings.onsuccess = () => {
				if (getSettings.result) {
					tx.objectStore('settings').put(
						{ ...getSettings.result, celebratedMilestones: [] },
						'app'
					);
				}
			};
			tx.oncomplete = () => {
				db.close();
				resolve();
			};
			tx.onerror = () => reject(tx.error);
		});
	}, today);

	await page.goto('/');
	const overlay = page.getByTestId('celebration-overlay');
	await expect(overlay).toBeVisible({ timeout: 10_000 });
	await expect(page.getByTestId('celebration-skip')).toBeVisible();
	await page.getByTestId('celebration-skip').click();
	await expect(overlay).not.toBeVisible();
});
