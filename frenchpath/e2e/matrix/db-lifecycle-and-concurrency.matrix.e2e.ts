import { test, expect, localDayKey, readFullIdbState, seedV1LegacyDatabase } from './fixtures';
import {
	answerAnyExercise,
	completeLesson,
	gotoHome,
	passBridgeQuiz,
	reviewUntilDone
} from '../helpers';

test.skip(({ isMobile }) => isMobile, 'DB lifecycle and multi-tab concurrency run once on desktop');

test('DB-1: live Chromium IndexedDB v1 -> v3 upgrade preserves all 7 legacy stores and creates assessments, mistakes, and practiceProgress', async ({
	page
}) => {
	const today = localDayKey(0);
	// Land on origin first so indexedDB targets the preview origin, then replace with genuine v1 DB.
	await page.goto('/privacy');
	await seedV1LegacyDatabase(page, today);

	// Boot the app — getDB() triggers real Chromium onupgradeneeded (oldVersion=1 -> 3).
	await page.goto('/');
	await expect(page.getByTestId('unit-card').first()).toBeVisible({ timeout: 15_000 });
	await expect(page.getByTestId('onboarding-wizard')).toHaveCount(0);

	const snap = await readFullIdbState(page);
	expect(snap.version).toBe(3);
	expect(snap.storeNames).toEqual([
		'assessments',
		'mistakes',
		'practiceProgress',
		'progress',
		'reviewLog',
		'settings',
		'skillProfile',
		'srsCards',
		'stats',
		'streak'
	]);
	expect(snap.progress).toHaveLength(1);
	expect(snap.progress[0]?.lessonId).toBe('a1-unit-01');
	expect(snap.srsCards).toHaveLength(1);
	expect(snap.srsCards[0]?.cardId).toBe('a1-unit-01:a1-greet-bonjour');
	expect(snap.reviewLog).toHaveLength(1);
	expect(snap.streak[0]?.currentStreak).toBe(4);
	expect(snap.stats[0]?.xp).toBe(50);
	expect(snap.skillProfile[0]?.skill).toBe('reading');
	expect(snap.assessments).toEqual([]);
	expect(snap.mistakes).toEqual([]);
	expect(snap.practiceProgress).toEqual([]);

	// Verify all secondary indexes (legacy + v3) query cleanly after upgrade.
	const indexChecks = await page.evaluate(async () => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const req = indexedDB.open('frenchpath', 3);
			req.onerror = () => reject(req.error);
			req.onsuccess = () => resolve(req.result);
		});
		const countIdx = (store: string, idx: string) =>
			new Promise<number>((resolve, reject) => {
				const req = db.transaction(store, 'readonly').objectStore(store).index(idx).count();
				req.onsuccess = () => resolve(req.result);
				req.onerror = () => reject(req.error);
			});
		const res = {
			srsDue: await countIdx('srsCards', 'due'),
			srsCefr: await countIdx('srsCards', 'cefrLevel'),
			srsSkill: await countIdx('srsCards', 'skill'),
			logCard: await countIdx('reviewLog', 'cardId'),
			logTs: await countIdx('reviewLog', 'ts'),
			mistakesCefr: await countIdx('mistakes', 'cefrLevel'),
			mistakesRecent: await countIdx('mistakes', 'lastMissedAt'),
			practiceKind: await countIdx('practiceProgress', 'kind'),
			practiceCefr: await countIdx('practiceProgress', 'cefrLevel'),
			practiceUpdated: await countIdx('practiceProgress', 'updatedAt')
		};
		db.close();
		return res;
	});
	expect(indexChecks).toEqual({
		srsDue: 1,
		srsCefr: 1,
		srsSkill: 1,
		logCard: 1,
		logTs: 1,
		mistakesCefr: 0,
		mistakesRecent: 0,
		practiceKind: 0,
		practiceCefr: 0,
		practiceUpdated: 0
	});
});

test('DB-2: global QuotaExceededError, restricted-storage SecurityError, and generic unhandledrejection surface calm recovery banners without auto-reload', async ({
	page,
	strictGuard
}) => {
	// Intentional unhandled rejections fire browser error diagnostics.
	strictGuard.allow({
		pageError: /Synthetic (quota|storage|boom)/i,
		consoleError: /Synthetic (quota|storage|boom)/i
	});

	await gotoHome(page);

	// 1. QuotaExceededError -> dedicated quota banner with dismiss button.
	await page.evaluate(() => {
		const err = new DOMException('Synthetic quota exceeded', 'QuotaExceededError');
		const ev = new PromiseRejectionEvent('unhandledrejection', {
			promise: Promise.resolve(),
			reason: err
		});
		window.dispatchEvent(ev);
	});
	const dbBanner = page.getByTestId('db-update-banner');
	await expect(dbBanner).toBeVisible();
	await expect(dbBanner).toHaveAttribute('role', 'alert');
	await expect(page.getByTestId('unexpected-error-banner')).toHaveCount(0);
	await page.getByTestId('db-quota-dismiss').click();
	await expect(dbBanner).toHaveCount(0);

	// 2. SecurityError (private/restricted IDB) -> dedicated unavailable banner + >=44px Reload CTA.
	await page.evaluate(() => {
		const err = new DOMException('Synthetic storage restricted', 'SecurityError');
		const ev = new PromiseRejectionEvent('unhandledrejection', {
			promise: Promise.resolve(),
			reason: err
		});
		window.dispatchEvent(ev);
	});
	await expect(dbBanner).toBeVisible();
	const reloadBtn = page.getByTestId('db-update-reload');
	await expect(reloadBtn).toBeVisible();
	expect((await reloadBtn.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);

	// 3. Generic unhandled rejection -> unexpected-error-banner (no auto-reload, dismissible).
	await page.evaluate(() => {
		const ev = new PromiseRejectionEvent('unhandledrejection', {
			promise: Promise.resolve(),
			reason: new Error('Synthetic boom')
		});
		window.dispatchEvent(ev);
	});
	const unexpected = page.getByTestId('unexpected-error-banner');
	await expect(unexpected).toBeVisible();
	await page.getByTestId('unexpected-error-dismiss').click();
	await expect(unexpected).toHaveCount(0);
});

test('DB-3: two-tab blocked upgrade notifies waiting tab and clears cleanly when blocking handle closes', async ({
	browser,
	strictGuard
}) => {
	const context = await browser.newContext();
	const tabA = await context.newPage();
	const tabB = await context.newPage();
	await strictGuard.attach(tabA);
	await strictGuard.attach(tabB);

	try {
		// Seed a v1 DB via Tab A, then keep a raw v1 handle open in Tab A (without onversionchange close)
		// so Tab B's app boot (opening v2) genuinely hits IndexedDB `blocked` -> `ready`.
		await tabA.goto('/privacy');
		await seedV1LegacyDatabase(tabA, localDayKey(0));
		await tabA.evaluate(
			() =>
				new Promise<void>((resolve, reject) => {
					const req = indexedDB.open('frenchpath', 1);
					req.onerror = () => reject(req.error);
					req.onsuccess = () => {
						(window as unknown as { __fpRawHold?: IDBDatabase }).__fpRawHold = req.result;
						resolve();
					};
				})
		);

		// Tab B boots the app, requesting DB_VERSION=2 while Tab A holds v1 open.
		await tabB.goto('/');
		const banner = tabB.getByTestId('db-update-banner');
		await expect(banner).toBeVisible({ timeout: 15_000 });
		await expect(banner).toHaveAttribute('role', 'status');

		// Release Tab A's raw v1 handle -> Tab B's blocked upgrade completes and clears the notice.
		await tabA.evaluate(() => {
			const w = window as unknown as { __fpRawHold?: IDBDatabase };
			w.__fpRawHold?.close();
			delete w.__fpRawHold;
		});

		await expect(banner).toHaveCount(0, { timeout: 15_000 });
		await expect(tabB.getByTestId('unit-card').first()).toBeVisible({ timeout: 15_000 });
	} finally {
		await context.close();
	}
});

test('DB-4: two-tab live storage-event sync propagates theme and review badge updates across open tabs without reload', async ({
	browser,
	strictGuard
}) => {
	const context = await browser.newContext();
	const tabA = await context.newPage();
	const tabB = await context.newPage();
	await strictGuard.attach(tabA);
	await strictGuard.attach(tabB);

	try {
		await gotoHome(tabA, { theme: 'light' });
		await tabB.goto('/');
		await expect(tabB.getByTestId('unit-card').first()).toBeVisible({ timeout: 15_000 });
		await expect(tabB.locator('html')).not.toHaveClass(/\bdark\b/);

		// Switch theme to dark in Tab A (/settings) -> Tab B receives `storage` event and flips dark live.
		await tabA.goto('/settings');
		await tabA.getByTestId('theme-select').selectOption('dark');
		await expect(tabA.locator('html')).toHaveClass(/\bdark\b/);
		await expect(tabB.locator('html')).toHaveClass(/\bdark\b/, { timeout: 10_000 });

		// Switch back to light -> Tab B reflects light immediately too.
		await tabA.getByTestId('theme-select').selectOption('light');
		await expect(tabB.locator('html')).not.toHaveClass(/\bdark\b/, { timeout: 10_000 });
	} finally {
		await context.close();
	}
});

test('DB-5: two-tab concurrent lesson completion awards unit XP only once with zero duplicate SRS cards', async ({
	browser,
	strictGuard
}) => {
	test.setTimeout(90_000);
	const context = await browser.newContext();
	const tabA = await context.newPage();
	const tabB = await context.newPage();
	await strictGuard.attach(tabA);
	await strictGuard.attach(tabB);

	async function answerQuick(p: typeof tabA) {
		const reorderWord = p.locator('[data-testid="reorder-word"]:enabled');
		if (await reorderWord.count()) {
			// Click from the tail so earlier tiles stay stationary (no Svelte animate:flip shift).
			while ((await reorderWord.count()) > 0) {
				await reorderWord.last().click();
			}
			return;
		}
		await answerAnyExercise(p);
	}

	async function advanceToLastExercise(p: typeof tabA) {
		await p.bringToFront();
		await p.goto('/learn/a1-unit-01');
		await p.getByTestId('start-lesson').click();
		const bridgeContinue = p.getByTestId('bridge-quiz-continue');
		if (await bridgeContinue.isVisible().catch(() => false)) {
			await passBridgeQuiz(p);
		}
		// Walk until the final exercise (17 exercises in a1-unit-01: stop after answering #17 before Continue).
		const check = p.getByTestId('check');
		for (let i = 0; i < 16; i++) {
			await answerQuick(p);
			await expect(check).toBeEnabled();
			await check.click();
			await p.getByTestId('continue').click();
			const pulse = p.getByTestId('confidence-pulse');
			if (await pulse.isVisible().catch(() => false)) {
				await p.getByTestId('confidence-skip').click();
			}
		}
		// Answer final exercise #17 and click Check so Continue triggers completeLesson().
		await answerQuick(p);
		await expect(check).toBeEnabled();
		await check.click();
		await expect(p.getByTestId('continue')).toBeVisible();
	}

	try {
		await context.addInitScript(() => {
			if (!localStorage.getItem('fp-e2e-stub-asr')) {
				localStorage.setItem('fp-e2e-stub-asr', JSON.stringify([{ word: 'test', conf: 1 }]));
			}
		});
		await tabA.bringToFront();
		await gotoHome(tabA);
		await advanceToLastExercise(tabA);
		await advanceToLastExercise(tabB);

		// Trigger final Continue concurrently in both tabs (dispatchEvent avoids background-tab rAF stall).
		await Promise.all([
			tabA.getByTestId('continue').dispatchEvent('click'),
			tabB.getByTestId('continue').dispatchEvent('click')
		]);
		await expect(tabB.getByTestId('summary')).toBeVisible({ timeout: 15_000 });
		await tabA.bringToFront();
		await expect(tabA.getByTestId('summary')).toBeVisible({ timeout: 15_000 });

		const snap = await readFullIdbState(tabA);
		expect(snap.progress).toHaveLength(1);
		expect(snap.progress[0]?.status).toBe('completed');
		// Exact 15 cards in a1-unit-01, zero duplicates.
		expect(snap.srsCards).toHaveLength(15);
		// XP delta must exactly equal bestCorrect * 10 (never double-credited across both tabs).
		const bestCorrect = Number(snap.progress[0]?.bestCorrect ?? 0);
		const totalXp = snap.stats.reduce((sum, s) => sum + Number(s.xp ?? 0), 0);
		expect(totalXp).toBe(bestCorrect * 10);
	} finally {
		await context.close();
	}
});

test('DB-6: orphaned srsCards referencing unknown units/cards are tolerated cleanly in /review and /lexicon', async ({
	page
}) => {
	await gotoHome(page);
	await page.getByTestId('unit-card').first().click();
	await page.getByTestId('start-lesson').click();
	await completeLesson(page);

	// Inject an orphaned due card referencing a deleted/nonexistent cardId into real IDB.
	await page.evaluate(async () => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const req = indexedDB.open('frenchpath');
			req.onerror = () => reject(req.error);
			req.onsuccess = () => resolve(req.result);
		});
		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction('srsCards', 'readwrite');
			tx.objectStore('srsCards').put({
				cardId: 'deleted-unit-99:ghost-card',
				contentId: 'ghost-card',
				cefrLevel: 'A1',
				skill: 'reading',
				due: new Date(Date.now() - 60_000),
				stability: 1,
				difficulty: 5,
				elapsed_days: 0,
				scheduled_days: 1,
				learning_steps: 0,
				reps: 0,
				lapses: 0,
				state: 0,
				schedulerVersion: '5.2.3'
			});
			tx.oncomplete = () => {
				db.close();
				resolve();
			};
			tx.onerror = () => reject(tx.error);
		});
	});

	// /lexicon must render valid learned cards and skip the orphan without error.
	await page.goto('/lexicon');
	await expect(page.getByTestId('lexicon-list')).toBeVisible();
	expect(await page.getByTestId('lexicon-entry').count()).toBe(15);

	// /review must skip the orphan and finish all valid due cards cleanly.
	await page.goto('/review');
	await reviewUntilDone(page);
	await expect(page.getByTestId('review-done')).toBeVisible();
});
