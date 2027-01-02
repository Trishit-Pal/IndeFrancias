import { test, expect } from '@playwright/test';
import {
	gotoHome,
	completeLesson,
	confirmRestoreAndReload,
	exportBackupViaSettings,
	importBackupFile,
	skipOnboardingViaIdb
} from './helpers';

test('backup round-trip restores progress after reset', async ({ page }) => {
	test.setTimeout(60_000);
	await gotoHome(page);
	await page.getByTestId('unit-card').first().click();
	await page.getByTestId('start-lesson').click();
	await completeLesson(page);
	await page.getByRole('link', { name: 'Back to path' }).click();

	const backupJson = await exportBackupViaSettings(page);

	await page.getByTestId('reset-progress').click();
	await page.getByTestId('reset-confirm').click();
	await expect(page.getByTestId('reset-progress')).toBeVisible({ timeout: 15_000 });

	await page.goto('/');
	await expect(
		page.getByTestId('onboarding-wizard').or(page.getByTestId('unit-card').first())
	).toBeVisible();
	if (await page.getByTestId('onboarding-wizard').isVisible()) {
		await skipOnboardingViaIdb(page);
		await page.reload();
	}
	await expect(page.getByTestId('unit-card').first()).not.toContainText('✓');

	await importBackupFile(page, backupJson);
	await page.getByRole('navigation').getByRole('link', { name: 'Learn' }).click();
	await expect(page.getByTestId('unit-card').first()).toContainText('✓');

	// Restoring over existing progress saves a safety copy first (the fresh restore above had none).
	await importBackupFile(page, backupJson, false);
	await expect(page.getByTestId('import-preview')).toBeVisible();
	const safetyCopy = page.waitForEvent('download');
	await confirmRestoreAndReload(page);
	expect((await safetyCopy).suggestedFilename()).toMatch(/^frenchpath-backup-.*\.json$/);
});

test('restore preview cannot be cancelled or closed while the safety copy is being made', async ({
	page
}) => {
	test.setTimeout(60_000);
	await gotoHome(page);
	await page.getByTestId('unit-card').first().click();
	await page.getByTestId('start-lesson').click();
	await completeLesson(page);
	await page.getByRole('link', { name: 'Back to path' }).click();
	const backupJson = await exportBackupViaSettings(page);

	await importBackupFile(page, backupJson, false);
	await expect(page.getByTestId('import-preview')).toBeVisible();

	// Hold the safety copy open: building the backup hashes it with crypto.subtle.digest, so a gate
	// there keeps the restore in flight until the test releases it (no timing luck).
	await page.evaluate(() => {
		const win = window as unknown as {
			__releaseCopy: () => void;
			__restoreDigest: () => void;
		};
		const gate = new Promise<void>((resolve) => (win.__releaseCopy = resolve));
		const original = SubtleCrypto.prototype.digest;
		win.__restoreDigest = () => {
			SubtleCrypto.prototype.digest = original;
		};
		SubtleCrypto.prototype.digest = function (this: SubtleCrypto, ...args) {
			return gate.then(() => original.apply(this, args));
		};
	});
	const safetyCopy = page.waitForEvent('download');
	await page.getByTestId('import-confirm').click();

	await expect(page.getByTestId('import-confirm')).toBeDisabled();
	await page.keyboard.press('Escape');
	await expect(page.getByTestId('import-preview')).toBeVisible();
	await expect(page.getByTestId('import-cancel')).toBeDisabled();
	// A second and third Escape must not close it either (the browser stops allowing cancel).
	await page.keyboard.press('Escape');
	await expect(page.getByTestId('import-preview')).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page.getByTestId('import-preview')).toBeVisible();

	await page.evaluate(() => {
		const win = window as unknown as { __releaseCopy: () => void; __restoreDigest: () => void };
		win.__releaseCopy();
		win.__restoreDigest();
	});
	expect((await safetyCopy).suggestedFilename()).toMatch(/^frenchpath-backup-.*\.json$/);
	await expect(page.getByTestId('restore-complete')).toBeVisible({ timeout: 15_000 });
});

test('home nudges a backup after progress and goes quiet once exported', async ({ page }) => {
	await gotoHome(page);
	await page.getByTestId('unit-card').first().click();
	await page.getByTestId('start-lesson').click();
	await completeLesson(page);
	await page.getByRole('link', { name: 'Back to path' }).click();
	await expect(page.getByTestId('backup-nudge')).toBeVisible();

	await exportBackupViaSettings(page);
	await page.goto('/');
	await expect(page.getByTestId('unit-card').first()).toBeVisible();
	await expect(page.getByTestId('backup-nudge')).toBeHidden();
});

test('corrupt backup shows error and preserves existing progress', async ({ page }) => {
	await gotoHome(page);
	await page.getByTestId('unit-card').first().click();
	await page.getByTestId('start-lesson').click();
	await completeLesson(page);
	await page.getByRole('link', { name: 'Back to path' }).click();

	await page.goto('/settings');
	await page.getByTestId('backup-file-input').setInputFiles({
		name: 'bad.json',
		mimeType: 'application/json',
		buffer: Buffer.from('{not valid json')
	});
	await expect(page.getByTestId('settings-message')).toContainText(/valid JSON|failed/i);

	await page.goto('/');
	await expect(page.getByTestId('unit-card').first()).toContainText('✓');
});

test('export shows last export timestamp', async ({ page }) => {
	await gotoHome(page);
	await page.goto('/settings');
	await page.getByTestId('backup-export').click();
	await expect(page.getByTestId('last-export')).toBeVisible();
});

test('reset clears progress and shows onboarding again', async ({ page }) => {
	await gotoHome(page);
	await page.getByTestId('unit-card').first().click();
	await page.getByTestId('start-lesson').click();
	await completeLesson(page);
	await page.getByRole('link', { name: 'Back to path' }).click();

	await page.goto('/settings');
	await page.getByTestId('reset-progress').click();
	await page.getByTestId('reset-confirm').click();
	await expect(page.getByTestId('reset-progress')).toBeVisible({ timeout: 15_000 });

	await page.goto('/', { waitUntil: 'domcontentloaded' });

	await expect(page.getByTestId('onboarding-wizard')).toBeVisible();
});

test('tampered backup checksum is rejected', async ({ page }) => {
	await gotoHome(page);
	const json = await exportBackupViaSettings(page);
	const file = JSON.parse(json) as { checksum: string };
	file.checksum = 'tampered';
	await page.goto('/settings');
	await page.getByTestId('backup-file-input').setInputFiles({
		name: 'bad-checksum.json',
		mimeType: 'application/json',
		buffer: Buffer.from(JSON.stringify(file))
	});
	await expect(page.getByTestId('settings-message')).toContainText(/checksum|integrity|failed/i);
});

test('restore-complete notice clears when another backup file is chosen', async ({ page }) => {
	test.setTimeout(60_000);
	await gotoHome(page);
	await page.getByTestId('unit-card').first().click();
	await page.getByTestId('start-lesson').click();
	await completeLesson(page);
	await page.getByRole('link', { name: 'Back to path' }).click();
	const backupJson = await exportBackupViaSettings(page);

	await importBackupFile(page, backupJson, false);
	await page.getByTestId('import-confirm').click();
	await expect(page.getByTestId('restore-complete')).toBeVisible({ timeout: 15_000 });

	await importBackupFile(page, backupJson, false);
	await expect(page.getByTestId('import-preview')).toBeVisible();
	await expect(page.getByTestId('restore-complete')).toBeHidden();
});

test("a refused backup file is explained in the learner's language", async ({ page }) => {
	await gotoHome(page);
	await page.goto('/settings');
	await page.getByTestId('language-select').selectOption('hi');
	await page.getByTestId('backup-file-input').setInputFiles({
		name: 'bad.json',
		mimeType: 'application/json',
		buffer: Buffer.from('{not valid json')
	});
	const message = page.getByTestId('settings-message');
	await expect(message).toContainText(/[ऀ-ॿ]/);
	await expect(message).not.toContainText('valid JSON');
});

test('iOS WebKit browser tab triggers backup nudge after 3 days with Add-to-Home-Screen guidance', async ({
	page
}) => {
	await page.addInitScript(() => {
		Object.defineProperty(navigator, 'userAgent', {
			configurable: true,
			value:
				'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
		});
		Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 5 });
	});

	const fourDaysAgo = new Date(Date.now() - 4 * 86_400_000).toISOString();
	await gotoHome(page, { lastExportAt: fourDaysAgo });
	await page.getByTestId('unit-card').first().click();
	await page.getByTestId('start-lesson').click();
	await completeLesson(page);
	await page.getByRole('link', { name: 'Back to path' }).click();

	await expect(page.getByTestId('backup-nudge')).toBeVisible();
	await expect(page.getByTestId('ios-backup-a2hs-hint')).toBeVisible();
});

test('Web Share Level 2 shares backup files on mobile browsers and ignores share sheet cancel', async ({
	page
}) => {
	await page.addInitScript(() => {
		const calls: { mode: string; files: string[] }[] = [];
		const win = window as unknown as {
			__shareCalls: typeof calls;
			__shareAborts: number;
			__shareAbort?: boolean;
		};
		win.__shareCalls = calls;
		win.__shareAborts = 0;
		Object.defineProperty(navigator, 'canShare', {
			configurable: true,
			value: (data: { files?: File[] }) => Array.isArray(data?.files) && data.files.length > 0
		});
		Object.defineProperty(navigator, 'share', {
			configurable: true,
			value: async (data: { files?: File[] }) => {
				if (win.__shareAbort) {
					win.__shareAborts += 1;
					const err = new Error('cancelled');
					err.name = 'AbortError';
					throw err;
				}
				calls.push({ mode: 'shared', files: (data.files ?? []).map((f) => f.name) });
			}
		});
	});

	await gotoHome(page);
	await page.goto('/settings');

	// Cancelled share sheet must not stamp lastExportAt or show an error.
	await page.evaluate(() => {
		(window as unknown as { __shareAbort?: boolean }).__shareAbort = true;
	});
	await page.getByTestId('backup-export').click();
	await expect
		.poll(() => page.evaluate(() => (window as unknown as { __shareAborts: number }).__shareAborts))
		.toBe(1);
	await expect(page.getByTestId('backup-export')).toBeEnabled();
	await expect(page.getByTestId('last-export')).toHaveCount(0);

	// Completed share sheet stamps lastExportAt and passes the JSON file.
	await page.evaluate(() => {
		(window as unknown as { __shareAbort?: boolean }).__shareAbort = false;
	});
	await page.getByTestId('backup-export').click();
	await expect(page.getByTestId('last-export')).toBeVisible();
	const calls = await page.evaluate(
		() => (window as unknown as { __shareCalls: { files: string[] }[] }).__shareCalls
	);
	expect(calls).toHaveLength(1);
	expect(calls[0]?.files[0]).toMatch(/^frenchpath-backup-.*\.json$/);
});
