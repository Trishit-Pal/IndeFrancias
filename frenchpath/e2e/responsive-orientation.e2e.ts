import { test, expect, type Page } from '@playwright/test';
import { gotoHome } from './helpers';

// Multi-device, aspect-ratio, and live orientation matrix. Runs once on the
// desktop project so every device tier (320px cover phone through 2560px ultrawide)
// is verified without duplicating across Playwright projects.
test.skip(({ isMobile }) => isMobile, 'driven across explicit device matrix on desktop project');

interface DeviceProfile {
	name: string;
	width: number;
	height: number;
	expectedNav: 'bottom' | 'rail' | 'top';
}

const MATRIX: DeviceProfile[] = [
	{ name: 'cover-phone-320', width: 320, height: 568, expectedNav: 'bottom' },
	{ name: 'phone-portrait-390', width: 390, height: 844, expectedNav: 'bottom' },
	{ name: 'phone-landscape-844', width: 844, height: 390, expectedNav: 'rail' },
	{ name: 'foldable-square-717', width: 717, height: 512, expectedNav: 'bottom' },
	{ name: 'tablet-portrait-768', width: 768, height: 1024, expectedNav: 'top' },
	{ name: 'tablet-landscape-1024', width: 1024, height: 768, expectedNav: 'top' },
	{ name: 'laptop-1280', width: 1280, height: 800, expectedNav: 'top' },
	{ name: 'ultrawide-2560', width: 2560, height: 1440, expectedNav: 'top' }
];

async function expectNoHorizontalOverflow(page: Page, context: string) {
	const dims = await page.evaluate(() => ({
		scrollWidth: document.documentElement.scrollWidth,
		clientWidth: document.documentElement.clientWidth
	}));
	expect(
		dims.scrollWidth,
		`${context}: horizontal overflow (${dims.scrollWidth} > ${dims.clientWidth})`
	).toBeLessThanOrEqual(dims.clientWidth + 1);
}

for (const device of MATRIX) {
	test(`${device.name} (${device.width}x${device.height}): 3-tier nav & core routes fit cleanly`, async ({
		page
	}) => {
		await page.setViewportSize({ width: device.width, height: device.height });
		await gotoHome(page);

		await expectNoHorizontalOverflow(page, `${device.name} /`);

		const desktopHeader = page.getByTestId('desktop-header');
		const mobileNav = page.locator('nav.fp-mobile-nav');

		if (device.expectedNav === 'top') {
			await expect(desktopHeader).toBeVisible();
			await expect(mobileNav).toBeHidden();
			const links = desktopHeader.locator('nav a');
			expect(await links.count()).toBe(4);
			for (let i = 0; i < 4; i++) {
				const box = await links.nth(i).boundingBox();
				expect(box).not.toBeNull();
				expect(box!.height).toBeGreaterThanOrEqual(44);
				expect(box!.x + box!.width).toBeLessThanOrEqual(device.width + 1);
			}
		} else if (device.expectedNav === 'rail') {
			await expect(desktopHeader).toBeHidden();
			await expect(mobileNav).toBeVisible();
			const navBox = await mobileNav.boundingBox();
			expect(navBox).not.toBeNull();
			expect(navBox!.x).toBeLessThanOrEqual(1);
			expect(navBox!.width).toBeLessThanOrEqual(96);
			expect(navBox!.height).toBeGreaterThanOrEqual(device.height - 2);
		} else {
			await expect(desktopHeader).toBeHidden();
			await expect(mobileNav).toBeVisible();
			const navBox = await mobileNav.boundingBox();
			expect(navBox).not.toBeNull();
			expect(navBox!.y).toBeGreaterThan(device.height - 110);
			const links = mobileNav.locator('a');
			expect(await links.count()).toBe(4);
			for (let i = 0; i < 4; i++) {
				const box = await links.nth(i).boundingBox();
				expect(box).not.toBeNull();
				expect(box!.height).toBeGreaterThanOrEqual(44);
				expect(box!.width).toBeGreaterThanOrEqual(44);
			}
		}

		if (device.name === 'phone-portrait-390' || device.name === 'phone-landscape-844') {
			const cta = page.getByTestId('voyage-next');
			const box = await cta.boundingBox();
			expect(box).not.toBeNull();
			expect(box!.y + box!.height, `${device.name}: primary CTA above fold`).toBeLessThanOrEqual(
				device.height
			);
		}

		if (device.name === 'ultrawide-2560') {
			const mainBox = await page.locator('main').first().boundingBox();
			expect(mainBox).not.toBeNull();
			expect(mainBox!.width).toBeLessThanOrEqual(1260);
			const rightGutter = device.width - (mainBox!.x + mainBox!.width);
			expect(Math.abs(mainBox!.x - rightGutter)).toBeLessThanOrEqual(4);
		}

		for (const route of ['/progress', '/settings', '/review', '/learn/a1-unit-01', '/privacy']) {
			await page.goto(route);
			await expect(page.locator('#main')).toBeVisible();
			await expectNoHorizontalOverflow(page, `${device.name} ${route}`);
			if (route === '/progress') {
				const heatmap = page.getByTestId('heatmap-grid');
				await expect(heatmap).toBeVisible();
				const hBox = await heatmap.boundingBox();
				expect(hBox).not.toBeNull();
				expect(hBox!.height, `${device.name}: heatmap stays compact`).toBeLessThanOrEqual(260);
			}
		}
	});
}

test('live orientation flip repositions nav, VoyageMap SVG route, and open GlossPopover', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await gotoHome(page);

	await expect(page.locator('.fp-voyage-v-rail')).toBeVisible();
	await expect(page.locator('.fp-voyage-h-rail')).toBeHidden();

	// Rotate live to landscape phone.
	await page.setViewportSize({ width: 844, height: 390 });
	await expect(page.locator('.fp-voyage-h-rail')).toBeVisible();
	await expect(page.locator('.fp-voyage-v-rail')).toBeHidden();
	await expect(page.locator('.fp-voyage-h-rail .fp-route-base')).toHaveAttribute('d', /M\s/);
	const railBox = await page.locator('nav.fp-mobile-nav').boundingBox();
	expect(railBox).not.toBeNull();
	expect(railBox!.width).toBeLessThanOrEqual(96);

	// Open GlossPopover inside a lesson, then rotate live from portrait -> landscape.
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/learn/a1-unit-01');
	const word = page.getByTestId('gloss-word').first();
	await expect(word).toBeVisible();
	await word.click();
	const popover = page.getByTestId('gloss-popover');
	await expect(popover).toBeVisible();

	await page.setViewportSize({ width: 844, height: 390 });
	// Wait briefly for orientation settle timer and rAF re-clamp.
	await page.waitForTimeout(260);
	if (await popover.isVisible()) {
		const pBox = await popover.boundingBox();
		expect(pBox).not.toBeNull();
		expect(pBox!.x).toBeGreaterThanOrEqual(0);
		expect(pBox!.y).toBeGreaterThanOrEqual(0);
		expect(pBox!.x + pBox!.width).toBeLessThanOrEqual(845);
		expect(pBox!.y + pBox!.height).toBeLessThanOrEqual(391);
	}
});

test('short landscape phone (667x375): modal scrolls & Continue button stays reachable', async ({
	page
}) => {
	await page.setViewportSize({ width: 667, height: 375 });
	await gotoHome(page);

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
	const skip = page.getByTestId('celebration-skip');
	await skip.scrollIntoViewIfNeeded();
	await expect(skip).toBeVisible();
	await skip.click();
	await expect(overlay).not.toBeVisible();
});

test('onboarding wizard has zero horizontal overflow on 320px cover phone and 844x390 landscape', async ({
	page
}) => {
	for (const size of [
		{ width: 320, height: 568 },
		{ width: 844, height: 390 }
	]) {
		await page.setViewportSize(size);
		await page.goto('/');
		await expect(page.getByTestId('onboarding-wizard')).toBeVisible();
		await expectNoHorizontalOverflow(page, `onboarding ${size.width}x${size.height} step 1`);
		await page.getByTestId('onboarding-next').click();
		await expectNoHorizontalOverflow(page, `onboarding ${size.width}x${size.height} step 2`);
		await page.getByTestId('onboarding-next').click();
		await expectNoHorizontalOverflow(page, `onboarding ${size.width}x${size.height} step 3`);
	}
});

test('PWA web manifest unlocks orientation (not locked to portrait)', async ({ request }) => {
	const res = await request.get('/manifest.webmanifest');
	expect(res.ok()).toBe(true);
	const manifest = (await res.json()) as { orientation?: string };
	expect(manifest.orientation).not.toBe('portrait');
});
