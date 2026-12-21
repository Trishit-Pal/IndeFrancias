import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const projectRoot = path.resolve(import.meta.dirname, '..');
const playwrightCli = require.resolve('@playwright/test/cli', { paths: [projectRoot] });

const args = process.argv.slice(2);
const modeIndex = args.findIndex((arg) => arg === '--matrix' || arg === '--full');
const mode = modeIndex >= 0 ? args[modeIndex] : '--full';
const extraArgs = args.filter((_, i) => i !== modeIndex);

const env = { ...process.env, E2E_FULL: '1' };

function run(cliArgs) {
	const result = spawnSync(process.execPath, [playwrightCli, ...cliArgs], {
		stdio: 'inherit',
		env,
		cwd: projectRoot
	});
	if (result.error) {
		console.error(result.error);
		process.exit(1);
	}
	if (result.status !== 0) {
		process.exit(result.status ?? 1);
	}
}

if (!process.env.PLAYWRIGHT_CHROME_PATH) {
	run(['install', 'chromium']);
}

const hasExplicitTarget = extraArgs.some((a) => !a.startsWith('-') && a.includes('.e2e.'));
const playwrightArgs =
	mode === '--matrix' && !hasExplicitTarget
		? ['test', 'e2e/matrix', ...extraArgs]
		: ['test', ...extraArgs];

run(playwrightArgs);
