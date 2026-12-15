import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const SRC_ROOT = join(import.meta.dirname, '..', '..');

function walkSourceFiles(dir: string): string[] {
	const out: string[] = [];
	for (const entry of readdirSync(dir)) {
		if (entry === 'paraglide') continue;
		const full = join(dir, entry);
		const st = statSync(full);
		if (st.isDirectory()) {
			out.push(...walkSourceFiles(full));
		} else if (
			/\.(ts|js|svelte)$/.test(entry) &&
			!entry.endsWith('.spec.ts') &&
			!entry.endsWith('.d.ts')
		) {
			out.push(full);
		}
	}
	return out;
}

const RUNTIME_FILES = walkSourceFiles(SRC_ROOT);

describe('runtime source security & bundle hygiene', () => {
	it('contains zero runtime imports of @anthropic-ai/sdk or ANTHROPIC_API_KEY', () => {
		const offenders: string[] = [];
		for (const file of RUNTIME_FILES) {
			const text = readFileSync(file, 'utf8');
			if (/@anthropic-ai\/sdk|ANTHROPIC_API_KEY/.test(text)) {
				offenders.push(relative(SRC_ROOT, file));
			}
		}
		expect(offenders).toEqual([]);
	});

	it('contains no hardcoded API keys, tokens, or private key blocks', () => {
		const secretPattern =
			/(sk-ant-[A-Za-z0-9_-]{10,}|AIzaSy[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}|xoxb-[A-Za-z0-9-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/;
		const offenders: string[] = [];
		for (const file of RUNTIME_FILES) {
			const text = readFileSync(file, 'utf8');
			if (secretPattern.test(text)) offenders.push(relative(SRC_ROOT, file));
		}
		expect(offenders).toEqual([]);
	});

	it('restricts VITE_E2E build-time test flag strictly to the audited ASR stub', () => {
		const hits = RUNTIME_FILES.filter((file) =>
			readFileSync(file, 'utf8').includes('VITE_E2E')
		).map((file) => relative(SRC_ROOT, file).replace(/\\/g, '/'));
		expect(hits).toEqual(['lib/speech/asr.ts']);
	});

	it('forbids raw {@html} rendering outside the build-time PWA manifest link', () => {
		const offenders: string[] = [];
		for (const file of RUNTIME_FILES) {
			if (!file.endsWith('.svelte')) continue;
			const text = readFileSync(file, 'utf8');
			const matches = [...text.matchAll(/\{@html\s+([^}]+)\}/g)];
			for (const match of matches) {
				const expr = match[1]?.trim() ?? '';
				const rel = relative(SRC_ROOT, file).replace(/\\/g, '/');
				if (!(rel === 'routes/+layout.svelte' && expr === 'webManifestLink')) {
					offenders.push(`${rel}: {@html ${expr}}`);
				}
			}
		}
		expect(offenders).toEqual([]);
	});
});
