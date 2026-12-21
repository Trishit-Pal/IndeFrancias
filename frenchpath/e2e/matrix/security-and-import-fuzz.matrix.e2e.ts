import { readFile } from 'node:fs/promises';
import {
	test,
	expect,
	buildSignedBackupJson,
	dispatchOversizedFile,
	readFullIdbState
} from './fixtures';
import {
	completeLesson,
	confirmRestoreAndReload,
	exportBackupViaSettings,
	gotoHome,
	importBackupFile,
	passBridgeQuiz,
	seedUnlockedCheckpoint,
	seedUnlockedExam
} from '../helpers';

test.skip(({ isMobile }) => isMobile, 'Security & adversarial fuzz suite runs once on desktop');

test('SEC-1: synthetic 51 MiB backup JSON and 76 MiB .fpsync file are rejected pre-parse without mutating IDB', async ({
	page
}) => {
	await gotoHome(page);
	const before = await readFullIdbState(page);

	await page.goto('/settings');
	await expect(page.getByTestId('backup-export')).toBeVisible();

	// 51 MiB JSON exceeds MAX_BACKUP_BYTES (50 MiB).
	await dispatchOversizedFile(page, 'backup-file-input', 'oversized.json', 51 * 1024 * 1024);
	await expect(page.getByTestId('settings-message')).toContainText(/50/);
	await expect(page.getByTestId('import-preview')).not.toBeVisible();

	// 76 MiB .fpsync exceeds MAX_SYNC_BYTES (75 MiB).
	await page.getByTestId('sync-passphrase').fill('ValidPassphrase!2026');
	await dispatchOversizedFile(page, 'sync-import', 'oversized.fpsync', 76 * 1024 * 1024);
	await expect(page.getByTestId('settings-message')).toContainText(/75/);
	await expect(page.getByTestId('sync-preview')).not.toBeVisible();

	const after = await readFullIdbState(page);
	expect(after.progress).toEqual(before.progress);
	expect(after.srsCards).toEqual(before.srsCards);
	expect(after.settings?.onboarded).toBe(before.settings?.onboarded);
});

test('SEC-2: checksum-valid hostile JSON backups (__proto__, extra key, duplicate PK, 9e15 epoch, v99) are rejected with zero prototype pollution or IDB mutation', async ({
	page
}) => {
	await gotoHome(page);
	await page.getByTestId('unit-card').first().click();
	await page.getByTestId('start-lesson').click();
	await completeLesson(page);

	const validJson = await exportBackupViaSettings(page);
	const validBackup = JSON.parse(validJson) as {
		schemaVersion: number;
		exportedAt: string;
		checksum: string;
		payload: Record<string, unknown>;
	};
	const baseline = await readFullIdbState(page);

	// 1. Prototype pollution keys (__proto__, constructor) are stripped cleanly by parseUntrustedJson
	// without polluting Object.prototype.
	const protoPayload = validJson.replace(
		'"payload":{',
		'"__proto__":{"polluted":true},"payload":{"__proto__":{"polluted":true},'
	);
	await importBackupFile(page, protoPayload, false);
	const protoPolluted = await page.evaluate(
		() => (({}) as Record<string, unknown>).polluted !== undefined
	);
	expect(protoPolluted, 'proto-pollution must not pollute Object.prototype').toBe(false);
	if (
		await page
			.getByTestId('import-preview')
			.isVisible()
			.catch(() => false)
	) {
		await page.getByTestId('import-cancel').click();
		await expect(page.getByTestId('import-preview')).not.toBeVisible();
	}

	// 2-5. Checksum-valid hostile JSON backups must be rejected at Zod/domain validation.
	const hostilePayloads: { label: string; json: string }[] = [
		// Unknown top-level key rejected by backupFileSchema.strict().
		{
			label: 'strict-extra-key',
			json: await buildSignedBackupJson(validBackup.payload, { evilExtraField: 'inject' })
		},
		// Duplicate primary key in progress array rejected by uniqueBy().
		{
			label: 'duplicate-progress-pk',
			json: await buildSignedBackupJson({
				...validBackup.payload,
				progress: [
					...(validBackup.payload.progress as Record<string, unknown>[]),
					...(validBackup.payload.progress as Record<string, unknown>[])
				]
			})
		},
		// Out-of-bounds epoch timestamp (9e15 > MAX_EPOCH_MS 8.64e15).
		{
			label: 'epoch-overflow',
			json: await buildSignedBackupJson({
				...validBackup.payload,
				progress: [
					{
						lessonId: 'a1-unit-01',
						status: 'completed',
						score: 100,
						attempts: 1,
						lastVisited: 9e15,
						cefrLevel: 'A1'
					}
				]
			})
		},
		// Unsupported future schemaVersion 99.
		{
			label: 'future-version-99',
			json: await buildSignedBackupJson(validBackup.payload, { schemaVersion: 99 })
		}
	];

	for (const hostile of hostilePayloads) {
		await importBackupFile(page, hostile.json, false);
		await expect(
			page.getByTestId('import-preview'),
			`${hostile.label} must not open preview`
		).not.toBeVisible();
		await expect(
			page.getByTestId('settings-message'),
			`${hostile.label} must surface error feedback`
		).toBeVisible();

		const polluted = await page.evaluate(
			() => (({}) as Record<string, unknown>).polluted !== undefined
		);
		expect(polluted, `${hostile.label} must not pollute Object.prototype`).toBe(false);
	}

	const after = await readFullIdbState(page);
	expect(after.progress).toEqual(baseline.progress);
	expect(after.srsCards.length).toBe(baseline.srsCards.length);
	expect(after.stats).toEqual(baseline.stats);
});

test('SEC-3: .fpsync passphrase floor, secret console hygiene, and v2 AAD/iteration/downgrade/version tamper rejection', async ({
	page,
	strictGuard
}) => {
	test.setTimeout(90_000);
	const passphrase = 'Soleil-Matrix-Secret-2026!';
	strictGuard.registerSecret(passphrase);

	await gotoHome(page);
	await page.goto('/settings');

	// 1. Sub-minimum passphrase (< 8 chars) rejected cleanly.
	const passInput = page.getByTestId('sync-passphrase');
	await passInput.fill('short7');
	await page.getByTestId('sync-export').click();
	await expect(page.getByTestId('settings-message')).toContainText(/8/);

	// 2. Valid passphrase exports genuine v2 AES-GCM envelope (PBKDF2 600,000 iterations).
	await passInput.fill(passphrase);
	const downloadPromise = page.waitForEvent('download');
	await page.getByTestId('sync-export').click();
	const download = await downloadPromise;
	const filePath = await download.path();
	expect(filePath).toBeTruthy();
	const rawSync = await readFile(filePath!, 'utf8');
	const envelope = JSON.parse(rawSync) as {
		formatVersion: number;
		kdf: { name: string; hash: string; iterations: number; salt: string };
		iv: string;
		ciphertext: string;
		createdAt: string;
	};
	expect(envelope.formatVersion).toBe(2);
	expect(envelope.kdf.iterations).toBe(600_000);

	// 3. Feed 4 tampered envelopes into sync-import; every single one must fail authentication/validation.
	const tampered: { name: string; body: Record<string, unknown> }[] = [
		{
			name: 'aad-createdAt-tamper',
			body: { ...envelope, createdAt: '2020-01-01T00:00:00.000Z' }
		},
		{
			name: 'kdf-iterations-tamper',
			body: { ...envelope, kdf: { ...envelope.kdf, iterations: 600_001 } }
		},
		{
			name: 'v2-to-v1-downgrade',
			body: { ...envelope, formatVersion: 1 }
		},
		{
			name: 'future-format-99',
			body: { ...envelope, formatVersion: 99 }
		}
	];

	const syncInput = page.getByTestId('sync-import');
	for (const variant of tampered) {
		await syncInput.setInputFiles({
			name: `${variant.name}.fpsync`,
			mimeType: 'application/json',
			buffer: Buffer.from(JSON.stringify(variant.body))
		});
		await expect(
			page.getByTestId('settings-message'),
			`${variant.name} must show error message`
		).toBeVisible({ timeout: 20_000 });
		await expect(
			page.getByTestId('sync-preview'),
			`${variant.name} must never open merge preview`
		).not.toBeVisible();
	}
});

test('SEC-4: importing a dark-Hindi backup realigns localStorage boot mirrors immediately before reload', async ({
	page
}) => {
	await gotoHome(page, { theme: 'light', uiLanguage: 'en', nativeLanguage: 'en' });
	const exported = await exportBackupViaSettings(page);
	const parsed = JSON.parse(exported) as { payload: { settings: Record<string, unknown> } };

	const darkHindiJson = await buildSignedBackupJson({
		...parsed.payload,
		settings: {
			...parsed.payload.settings,
			theme: 'dark',
			uiLanguage: 'hi',
			nativeLanguage: 'hi'
		}
	});

	// Import and confirm WITHOUT reloading yet -> verify boot mirrors already realigned!
	await importBackupFile(page, darkHindiJson, false);
	await expect(page.getByTestId('import-preview')).toBeVisible();
	await page.getByTestId('import-confirm').click();
	await expect(page.getByTestId('restore-complete')).toBeVisible({ timeout: 15_000 });

	const mirrorsBeforeReload = await page.evaluate(() => ({
		theme: localStorage.getItem('frenchpath:theme'),
		locale: localStorage.getItem('PARAGLIDE_LOCALE')
	}));
	expect(mirrorsBeforeReload.theme).toBe('dark');
	expect(mirrorsBeforeReload.locale).toBe('hi');

	// Reload -> synchronous /theme-init.js boots straight into dark + Hindi.
	await Promise.all([page.waitForEvent('load'), page.getByTestId('restore-reload').click()]);
	await expect(page.locator('html')).toHaveClass(/\bdark\b/);
	await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
});

test('SEC-5: active XSS probes in lexicon search, exercise inputs, and imported ttsVoice never execute', async ({
	page
}) => {
	const xssImg = '<img src=x onerror="window.__fpXssFired=1">';
	const xssScript = '<script>window.__fpXssFired=2</script>';

	await gotoHome(page);

	// 1. /lexicon search input
	await page.goto('/lexicon');
	await page.getByTestId('lexicon-search').fill(xssImg);
	await expect(
		page.getByTestId('lexicon-empty-search').or(page.getByTestId('lexicon-empty-learned')).first()
	).toBeVisible();
	await page.getByTestId('lexicon-search').fill(xssScript);

	// 2. Lesson text input (cloze exercise #3 on a1-unit-01)
	await page.goto('/learn/a1-unit-01');
	await page.getByTestId('start-lesson').click();
	if (
		await page
			.getByTestId('bridge-quiz-continue')
			.isVisible()
			.catch(() => false)
	) {
		await passBridgeQuiz(page);
	}
	for (let i = 0; i < 2; i++) {
		await page.getByTestId('mcq-option').first().click();
		await page.getByTestId('check').click();
		await page.getByTestId('continue').click();
	}
	await page.getByTestId('cloze-input').fill(xssImg);
	await page.getByTestId('check').click();
	await expect(page.getByTestId('feedback')).toBeVisible();

	// 3. Imported backup with XSS payload inside settings.ttsVoice
	const exported = await exportBackupViaSettings(page);
	const parsed = JSON.parse(exported) as { payload: { settings: Record<string, unknown> } };
	const xssBackup = await buildSignedBackupJson({
		...parsed.payload,
		settings: {
			...parsed.payload.settings,
			ttsVoice: xssImg
		}
	});
	await importBackupFile(page, xssBackup, false);
	await expect(page.getByTestId('import-preview')).toBeVisible();
	await confirmRestoreAndReload(page);

	await page.goto('/settings');
	await expect(page.getByTestId('theme-select')).toBeVisible();

	const fired = await page.evaluate(
		() => (window as unknown as { __fpXssFired?: unknown }).__fpXssFired
	);
	expect(fired).toBeUndefined();
});

test('SEC-6: strict Content-Security-Policy meta tag holds across all 10 route families and actively blocks inline script injection', async ({
	page,
	strictGuard
}) => {
	await gotoHome(page);
	await seedUnlockedCheckpoint(page, 'g1');
	await seedUnlockedExam(page, 'A2');

	const routes = [
		'/',
		'/learn/a1-unit-01',
		'/review',
		'/progress',
		'/settings',
		'/lexicon',
		'/placement',
		'/checkpoint/g1',
		'/exam/delf-a2',
		'/privacy'
	];

	for (const route of routes) {
		const res = await page.goto(route);
		await expect(page.locator('main').first()).toBeVisible({ timeout: 15_000 });
		const headerCsp = res?.headers()['content-security-policy'] ?? null;
		const metaCsp = await page.evaluate(
			() =>
				document
					.querySelector('meta[http-equiv="content-security-policy" i]')
					?.getAttribute('content') ?? null
		);
		const csp = headerCsp || metaCsp;
		expect(csp, `${route} must enforce CSP via HTTP header or meta tag`).toBeTruthy();
		expect(csp, `${route} default-src`).toContain("default-src 'self'");
		expect(csp, `${route} object-src`).toContain("object-src 'none'");
		expect(csp, `${route} base-uri`).toContain("base-uri 'self'");
		expect(csp, `${route} form-action`).toContain("form-action 'self'");
		// script-src must never permit 'unsafe-inline'
		const scriptSrcMatch = csp!.match(/script-src\s+([^;]+)/i);
		expect(scriptSrcMatch?.[1], `${route} script-src`).toBeTruthy();
		expect(scriptSrcMatch![1], `${route} script-src must forbid unsafe-inline`).not.toContain(
			"'unsafe-inline'"
		);
	}

	// Verify static SPA fallback shell (/200.html) also embeds the strict CSP meta tag.
	const shellResp = await page.request.get('/200.html');
	expect(shellResp.status()).toBe(200);
	const shellHtml = await shellResp.text();
	expect(shellHtml).toMatch(/meta\s+http-equiv="content-security-policy"/i);
	expect(shellHtml).toContain("default-src 'self'");

	// Prove live browser enforcement: injecting an inline <script> must trigger a script-src violation
	// and never execute.
	strictGuard.allow({
		cspViolation: /script-src/i,
		consoleError: /content security policy|refused to execute inline script/i
	});

	await page.goto('/privacy');
	await expect(page.getByTestId('privacy-page')).toBeVisible();
	await page.evaluate(() => {
		const s = document.createElement('script');
		s.textContent = 'window.__fpInlineExecuted = true;';
		document.body.appendChild(s);
	});

	const executed = await page.evaluate(
		() => (window as unknown as { __fpInlineExecuted?: boolean }).__fpInlineExecuted
	);
	expect(executed).toBeUndefined();

	await expect
		.poll(async () => {
			const violations = await strictGuard.readCspViolations(page);
			return violations.some((v) => /script-src/i.test(v.directive));
		})
		.toBe(true);
});
