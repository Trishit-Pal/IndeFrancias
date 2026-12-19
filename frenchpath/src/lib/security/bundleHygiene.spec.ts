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

	// Runtime source only (tests and generated paraglide output are skipped by walkSourceFiles).
	// vosk-browser's own use of new Function() lives in node_modules and is covered by the
	// owner-approved 'unsafe-eval' CSP entry, not by this scan.
	const DANGEROUS_SINKS: [string, RegExp][] = [
		['innerHTML', /\binnerHTML\b/],
		['outerHTML', /\bouterHTML\b/],
		['insertAdjacentHTML', /\binsertAdjacentHTML\b/],
		['document.write', /\bdocument\s*\.\s*write(ln)?\s*\(/],
		['eval()', /(^|[^.\w$])eval\s*\(/],
		['new Function()', /\bnew\s+Function\s*\(/]
	];

	/** Source with comments removed, so prose that names a sink is not flagged. */
	function codeOnly(text: string): string {
		return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
	}

	it.each(DANGEROUS_SINKS)('contains no %s sink', (_name, pattern) => {
		const offenders = RUNTIME_FILES.filter((file) =>
			pattern.test(codeOnly(readFileSync(file, 'utf8')))
		).map((file) => relative(SRC_ROOT, file).replace(/\\/g, '/'));
		expect(offenders).toEqual([]);
	});

	it('gives every target="_blank" link rel="noopener noreferrer"', () => {
		const offenders: string[] = [];
		for (const file of RUNTIME_FILES) {
			if (!file.endsWith('.svelte')) continue;
			const text = readFileSync(file, 'utf8');
			for (const [tag] of text.matchAll(/<a\b[^>]*>/g)) {
				if (!/target\s*=\s*["']_blank["']/.test(tag)) continue;
				const rel = /rel\s*=\s*["']([^"']*)["']/.exec(tag)?.[1] ?? '';
				const tokens = rel.split(/\s+/);
				if (!tokens.includes('noopener') || !tokens.includes('noreferrer')) {
					offenders.push(relative(SRC_ROOT, file).replace(/\\/g, '/'));
				}
			}
		}
		expect(offenders).toEqual([]);
	});

	it('makes no runtime fetch() to an absolute http(s) URL', () => {
		const offenders = RUNTIME_FILES.filter((file) =>
			/\bfetch\s*\(\s*[`'"]https?:\/\//.test(readFileSync(file, 'utf8'))
		).map((file) => relative(SRC_ROOT, file).replace(/\\/g, '/'));
		expect(offenders).toEqual([]);
	});

	// Guards the guards: a scan that matches nothing would pass forever.
	it('the sink patterns do catch what they claim to', () => {
		const sample = [
			'el.innerHTML = x',
			'el.outerHTML = x',
			'el.insertAdjacentHTML("beforeend", x)',
			'document.write(x)',
			'eval("1")',
			'new Function("return 1")'
		];
		DANGEROUS_SINKS.forEach(([, pattern], i) => expect(pattern.test(sample[i]!)).toBe(true));
		expect(DANGEROUS_SINKS[4]![1].test('model.eval(x)')).toBe(false);
		expect(codeOnly('// innerHTML is banned\nconst a = 1;')).not.toContain('innerHTML');
	});
});
