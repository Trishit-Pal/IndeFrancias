// Runs `npm audit --json` across the entire dependency tree (dependencies +
// devDependencies, covering every browser-bundled library) and enforces
// scripts/lib/auditPolicy.mjs. Run from frenchpath/: `npm run security:audit`.
import { spawnSync } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { findBlockingAdvisories, findServerSurfaceFiles } from './lib/auditPolicy.mjs';

async function listFiles(dir, base = dir) {
	const entries = await readdir(dir, { withFileTypes: true });
	const out = [];
	for (const entry of entries) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			out.push(...(await listFiles(full, base)));
		} else {
			out.push(path.relative(base, full));
		}
	}
	return out;
}

const ROOT_MIDDLEWARE_CANDIDATES = new Set([
	'middleware.js',
	'middleware.ts',
	'proxy.js',
	'proxy.ts'
]);

const rootMiddlewareFiles = (await readdir(path.resolve('.'), { withFileTypes: true }))
	.filter((entry) => entry.isFile() && ROOT_MIDDLEWARE_CANDIDATES.has(entry.name))
	.map((entry) => entry.name);
const srcFiles = (await listFiles(path.resolve('src'))).map((f) => path.join('src', f));
const serverFiles = findServerSurfaceFiles([...rootMiddlewareFiles, ...srcFiles]);

const npmExecPath = process.env.npm_execpath;
const res = npmExecPath
	? spawnSync(process.execPath, [npmExecPath, 'audit', '--json'], {
			encoding: 'utf8',
			maxBuffer: 20 * 1024 * 1024
		})
	: spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['audit', '--json'], {
			encoding: 'utf8',
			maxBuffer: 20 * 1024 * 1024,
			shell: process.platform === 'win32'
		});

if (res.error) {
	console.error(`security:audit: failed to invoke npm audit: ${res.error.message}`);
	process.exit(1);
}

let report;
try {
	report = JSON.parse(res.stdout || '{}');
} catch {
	console.error('security:audit: npm audit did not return valid JSON.');
	if (res.stderr) console.error(res.stderr.trim());
	process.exit(1);
}

if (report.error) {
	console.error(
		`security:audit: npm audit endpoint error (${report.error.code ?? 'unknown'}): ${report.error.summary ?? ''}`
	);
	process.exit(1);
}

const findings = findBlockingAdvisories(report, {
	hasServerSurface: serverFiles.length > 0
});

if (findings.length > 0) {
	for (const f of findings) {
		console.error(
			`BLOCKING [${f.severity.toUpperCase()}] ${f.packageName} (${f.ghsa}): ${f.title}`
		);
	}
	if (serverFiles.length > 0) {
		console.error(
			`Server files detected (disables static-SPA allowlist): ${serverFiles.join(', ')}`
		);
	}
	process.exit(1);
}

console.log(
	`security:audit OK — 0 blocking high/critical advisories across full dependency tree (server files: ${serverFiles.length}).`
);
