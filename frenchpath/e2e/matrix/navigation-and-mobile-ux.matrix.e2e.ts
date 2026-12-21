import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import {
	beginCheckpoint,
	gotoHome,
	seedUnlockedCheckpoint,
	seedUnlockedExam,
	skipOnboardingViaIdb
} from '../helpers';

async function expectNoBlockingA11yViolations(page: Page, label: string): Promise<void> {
	const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
	const blocking = results.violations.filter(
		(v) => v.impact === 'critical' || v.impact === 'serious'
	);
	const describe = (v: (typeof results.violations)[number]) =>
		`${v.id} (${v.impact}) x${v.nodes.length} -- ${v.nodes[0]?.target.join(' ') ?? ''} -- ${v.help}`;
	for (const v of results.violations) {
		if (blocking.includes(v)) continue;
		test.info().annotations.push({ type: `axe-advisory ${label}`, description: describe(v) });
	}
	expect(blocking.map(describe), `${label}: critical/serious axe violations`).toEqual([]);
}

test('NAV-1: /learn redirects to /, unknown checkpoint shows graceful error, and unknown exam renders 404 cleanly', async ({
	page,
	strictGuard
}) => {
	strictGuard.allow({
		consoleError: /404|not found|failed to load resource/i
	});

	await gotoHome(page);

	// /learn index redirects cleanly to / path map.
	await page.goto('/learn');
	await expect(page).toHaveURL(/\/$/);
	await expect(page.getByTestId('unit-card').first()).toBeVisible({ timeout: 15_000 });

	// Unknown checkpoint groupId renders graceful unknown-checkpoint heading.
	await page.goto('/checkpoint/does-not-exist');
	await expect(page.locator('main h1').first()).toBeVisible({ timeout: 15_000 });
	await expect(page.getByTestId('checkpoint-start')).toHaveCount(0);

	// Unknown exam slug renders 404 without crashing the shell.
	const resp = await page.goto('/exam/does-not-exist');
	expect(resp?.status()).toBe(404);
});

test('NAV-2: browser Back/Forward history across /, /progress, and /lexicon keeps URL, headings, and nav state in sync', async ({
	page
}) => {
	await gotoHome(page);

	await page.goto('/progress');
	await expect(page.locator('h1').first()).toBeVisible({ timeout: 15_000 });
	await expect(
		page.locator('a[aria-current="page"][href="/progress"]').filter({ visible: true }).first()
	).toBeVisible();

	await page.getByTestId('progress-lexicon-link').click();
	await expect(page).toHaveURL(/\/lexicon/);
	await expect(page.getByTestId('lexicon-page')).toBeVisible();

	await page.goBack();
	await expect(page).toHaveURL(/\/progress/);
	await expect(page.getByTestId('progress-lexicon-link')).toBeVisible();

	await page.goBack();
	await expect(page).toHaveURL(/\/$/);
	await expect(page.getByTestId('unit-card').first()).toBeVisible();

	await page.goForward();
	await expect(page).toHaveURL(/\/progress/);

	await page.goForward();
	await expect(page).toHaveURL(/\/lexicon/);
	await expect(page.getByTestId('lexicon-page')).toBeVisible();
});

test('NAV-3: ExitGuard intercepts mid-attempt departure on Escape/Stay vs Leave and cleans up body.fp-exam-mode', async ({
	page
}) => {
	await gotoHome(page);
	await seedUnlockedCheckpoint(page, 'g1');
	await seedUnlockedExam(page, 'A2');

	// 1. Checkpoint ExitGuard: Escape and Stay keep learner on /checkpoint/g1; Leave navigates home.
	await page.goto('/checkpoint/g1');
	await beginCheckpoint(page, 'g1', 'easy');

	const exitModal = page.getByTestId('lesson-exit-confirm');
	const homeLink = page.locator('main a[href="/"]').first();

	await homeLink.click();
	await expect(exitModal).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(exitModal).not.toBeVisible();
	await expect(page).toHaveURL(/\/checkpoint\/g1/);

	await homeLink.click();
	await expect(exitModal).toBeVisible();
	await page.getByTestId('lesson-exit-stay').click();
	await expect(exitModal).not.toBeVisible();
	await expect(page).toHaveURL(/\/checkpoint\/g1/);

	await homeLink.click();
	await expect(exitModal).toBeVisible();
	await page.getByTestId('lesson-exit-leave').click();
	await expect(page).toHaveURL(/\/$/);

	// 2. Mock Exam ExitGuard + body.fp-exam-mode cleanup.
	await page.goto('/exam/delf-a2');
	await expect(page.getByTestId('start-exam')).toBeVisible();
	await expect(page.locator('body')).toHaveClass(/\bfp-exam-mode\b/);

	await page.getByTestId('start-exam').click();
	await expect(page.getByTestId('exam-check')).toBeVisible();

	await page.locator('main a[href="/"]').first().click();
	await expect(exitModal).toBeVisible();
	await page.getByTestId('lesson-exit-leave').click();
	await expect(page).toHaveURL(/\/$/);
	await expect(page.locator('body')).not.toHaveClass(/\bfp-exam-mode\b/);
});

test('NAV-4: WCAG 2.1 A/AA axe-core scans pass in light and dark themes across /placement, /lexicon, /checkpoint/g1, /exam/delf-a2, and /privacy', async ({
	page
}) => {
	test.setTimeout(90_000);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await gotoHome(page, { theme: 'light' });
	await seedUnlockedCheckpoint(page, 'g1');
	await seedUnlockedExam(page, 'A2');

	const scenes: { theme: 'light' | 'dark' }[] = [{ theme: 'light' }, { theme: 'dark' }];

	for (const scene of scenes) {
		await skipOnboardingViaIdb(page, { theme: scene.theme });
		await page.evaluate((t) => localStorage.setItem('frenchpath:theme', t), scene.theme);

		await page.goto('/placement');
		await expect(page.getByTestId('placement-start')).toBeVisible({ timeout: 15_000 });
		await expectNoBlockingA11yViolations(page, `${scene.theme} /placement`);

		await page.goto('/lexicon');
		await expect(page.getByTestId('lexicon-page')).toBeVisible({ timeout: 15_000 });
		await expectNoBlockingA11yViolations(page, `${scene.theme} /lexicon`);

		await page.goto('/checkpoint/g1');
		await expect(page.getByTestId('checkpoint-start')).toBeVisible({ timeout: 15_000 });
		await expectNoBlockingA11yViolations(page, `${scene.theme} /checkpoint/g1`);

		await page.goto('/exam/delf-a2');
		await expect(page.getByTestId('start-exam')).toBeVisible({ timeout: 15_000 });
		await expectNoBlockingA11yViolations(page, `${scene.theme} /exam/delf-a2`);

		await page.goto('/privacy');
		await expect(page.getByTestId('privacy-page')).toBeVisible({ timeout: 15_000 });
		await expectNoBlockingA11yViolations(page, `${scene.theme} /privacy`);
	}
});

test('NAV-5: core routes maintain zero horizontal overflow and >= 44px touch targets across desktop and mobile viewports', async ({
	page
}) => {
	await gotoHome(page);

	const routes = ['/', '/progress', '/settings', '/lexicon', '/placement', '/privacy'];
	for (const route of routes) {
		await page.goto(route);
		await expect(page.locator('main').first()).toBeVisible({ timeout: 15_000 });

		const metrics = await page.evaluate(() => {
			const overflow = document.documentElement.scrollWidth - window.innerWidth;
			const undersized: string[] = [];
			const controls = document.querySelectorAll<HTMLElement>(
				'main button:not([data-testid="heatmap-cell"]), main a.btn-primary, main a.btn-secondary, main select, main input:not([type="checkbox"]):not([type="radio"]):not(.sr-only)'
			);
			for (const el of controls) {
				if (el.closest('[data-testid="xp-chart"]')) continue;
				const style = getComputedStyle(el);
				if (style.display === 'none' || style.visibility === 'hidden') continue;
				const rect = el.getBoundingClientRect();
				if (rect.width === 0 || rect.height === 0) continue;
				if (rect.height < 43.5) {
					const id =
						el.getAttribute('data-testid') ||
						el.getAttribute('aria-label') ||
						el.textContent?.trim().slice(0, 30) ||
						el.tagName;
					undersized.push(`${id} (${Math.round(rect.width)}x${Math.round(rect.height)})`);
				}
			}
			return { overflow, undersized };
		});

		expect(
			metrics.overflow,
			`${route} must have zero horizontal overflow (got +${metrics.overflow}px)`
		).toBeLessThanOrEqual(1);
		expect(
			metrics.undersized,
			`${route} primary controls must meet 44px touch target height`
		).toEqual([]);
	}
});
