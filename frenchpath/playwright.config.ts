import { defineConfig, devices } from '@playwright/test';

// PORT lets two checkouts run e2e side by side (default matches `vite preview`).
const port = Number(process.env.PORT ?? 4173);
// Tier-1 PR gate runs the 41 core specs; Tier-2 exhaustive matrix runs under E2E_FULL=1.
const isFullSuite = process.env.E2E_FULL === '1';

export default defineConfig({
	webServer: {
		command: `npm run build && npm run preview -- --port ${port}`,
		port,
		// Reuse a preview server already running locally (CI always starts fresh).
		reuseExistingServer: !process.env.CI,
		timeout: 180_000,
		// Build-time flag: enables the test-only ASR stub (src/lib/speech/asr.ts) in this build only.
		env: { VITE_E2E: '1' }
	},
	testMatch: '**/*.e2e.{ts,js}',
	testIgnore: isFullSuite ? [] : ['**/matrix/**'],
	// Many specs play a whole A1 lesson (some play it twice). Units 1 and 2 doubled in
	// length, which put those specs at 23-30 s against Playwright's 30 s default.
	timeout: 60_000,
	use: {
		launchOptions: {
			// Optional local browser override (e.g. pre-approved binary on managed Windows); unset in CI.
			...(process.env.PLAYWRIGHT_CHROME_PATH
				? { executablePath: process.env.PLAYWRIGHT_CHROME_PATH }
				: {}),
			// Let getUserMedia() succeed headlessly (no real mic in CI/automated runs).
			args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']
		}
	},
	projects: [
		{ name: 'desktop', use: { ...devices['Desktop Chrome'] } },
		{
			// Pixel-class viewport + touch. Curated to the specs that assert mobile
			// layout or a11y; widen testMatch once CI time is measured.
			name: 'mobile',
			use: { ...devices['Pixel 7'] },
			testMatch: [
				'**/accessibility.e2e.ts',
				'**/mobile.e2e.ts',
				'**/i18n-locales.e2e.ts',
				'**/i18n-first-visit.e2e.ts',
				...(isFullSuite ? ['**/matrix/navigation-and-mobile-ux.matrix.e2e.ts'] : [])
			]
		}
	]
});
