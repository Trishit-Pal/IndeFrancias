import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Guards WCAG AA (4.5:1) for every token used as body text, in both themes.
// Reads tokens.css directly so a palette edit that breaks legibility goes red.
const css = readFileSync(fileURLToPath(new URL('./tokens.css', import.meta.url)), 'utf8');

function block(selector: string): Record<string, string> {
	const start = css.indexOf(`${selector} {`);
	const body = css.slice(start, css.indexOf('}', start));
	const vars: Record<string, string> = {};
	for (const [, name, hex] of body.matchAll(/(--fp-[\w-]+):\s*(#[0-9a-f]{6})\b/gi))
		vars[name] = hex;
	return vars;
}

function luminance(hex: string): number {
	const [r, g, b] = [1, 3, 5].map((i) => {
		const v = parseInt(hex.slice(i, i + 2), 16) / 255;
		return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

/** sRGB mix of `pct`% a over b: what color-mix(in srgb, a pct%, b) paints. */
function mix(a: string, b: string, pct: number): string {
	const channel = (i: number) =>
		Math.round(
			(parseInt(a.slice(i, i + 2), 16) * pct + parseInt(b.slice(i, i + 2), 16) * (100 - pct)) / 100
		)
			.toString(16)
			.padStart(2, '0');
	return `#${channel(1)}${channel(3)}${channel(5)}`;
}

const AA = 4.5;
const TEXT_TOKENS = [
	'--fp-ink',
	'--fp-ink-soft',
	'--fp-muted',
	'--fp-saffron-text',
	'--fp-sage-text',
	'--fp-jaipur-text',
	'--fp-seine-text'
];
const themes = { light: block('.light'), dark: block('.dark') };

describe('token contrast (WCAG AA)', () => {
	it('helper rejects the raw terracotta fill as text on light canvas', () => {
		expect(contrast('#c86432', '#f7f3ec')).toBeLessThan(AA);
	});

	// DailyRitual's evening gradient is warm espresso-terracotta in both themes;
	// its lightest stops are hard-coded in that component (light #634031, dark #422d23).
	for (const stop of ['#634031', '#422d23']) {
		it(`--fp-ivory on the evening ritual gradient (${stop}) >= ${AA}`, () => {
			expect(contrast(themes.light['--fp-ivory'], stop)).toBeGreaterThanOrEqual(AA);
		});
	}

	for (const [theme, t] of Object.entries(themes)) {
		for (const token of TEXT_TOKENS) {
			for (const bg of ['--fp-canvas', '--fp-paper']) {
				it(`${theme}: ${token} on ${bg} >= ${AA}`, () => {
					expect(t[token], `${token} missing in ${theme}`).toBeDefined();
					expect(contrast(t[token], t[bg])).toBeGreaterThanOrEqual(AA);
				});
			}
		}
		// Home text sits directly on the journey sky (no card behind the mobile route).
		for (const token of ['--fp-ink', '--fp-muted', '--fp-jaipur-text']) {
			for (const bg of ['--fp-sky-mumbai', '--fp-sky-paris']) {
				it(`${theme}: ${token} on ${bg} >= ${AA}`, () => {
					expect(t[bg], `${bg} missing in ${theme}`).toBeDefined();
					expect(contrast(t[token], t[bg])).toBeGreaterThanOrEqual(AA);
				});
			}
		}
		it(`${theme}: --fp-error-text on the error banner tint >= ${AA}`, () => {
			const tint = mix(t['--fp-error'], t['--fp-paper'], 12); // InfoBanner --error ground
			expect(contrast(t['--fp-error-text'], tint)).toBeGreaterThanOrEqual(AA);
		});
		it(`${theme}: --fp-on-error on --fp-error >= ${AA}`, () => {
			expect(contrast(t['--fp-on-error'], t['--fp-error'])).toBeGreaterThanOrEqual(AA);
		});
		// --fp-primary resolves to --fp-jaipur-text (light) / --fp-jaipur (dark, same hex); test the literal.
		it(`${theme}: --fp-primary-foreground on --fp-jaipur-text (button fill) >= ${AA}`, () => {
			expect(contrast(t['--fp-primary-foreground'], t['--fp-jaipur-text'])).toBeGreaterThanOrEqual(
				AA
			);
		});
		it(`${theme}: --fp-jaipur-text on --fp-jaipur-light (chips, active nav) >= ${AA}`, () => {
			expect(contrast(t['--fp-jaipur-text'], t['--fp-jaipur-light'])).toBeGreaterThanOrEqual(AA);
		});
		it(`${theme}: --fp-ivory on --fp-navy (exam header & data-sovereignty card) >= ${AA}`, () => {
			expect(contrast(themes.light['--fp-ivory'], t['--fp-navy'])).toBeGreaterThanOrEqual(AA);
		});
		it(`${theme}: --fp-exam-timer-urgent on --fp-navy (urgent exam timer) >= ${AA}`, () => {
			expect(
				contrast(themes.light['--fp-exam-timer-urgent'], t['--fp-navy'])
			).toBeGreaterThanOrEqual(AA);
		});
		it(`${theme}: --fp-paper on --fp-sage-text (completed lesson node icon) >= ${AA}`, () => {
			expect(contrast(t['--fp-paper'], t['--fp-sage-text'])).toBeGreaterThanOrEqual(AA);
		});
		it(`${theme}: --fp-paper on --fp-saffron-text (current lesson node icon) >= ${AA}`, () => {
			expect(contrast(t['--fp-paper'], t['--fp-saffron-text'])).toBeGreaterThanOrEqual(AA);
		});
		it(`${theme}: --fp-saffron-text on 12% --fp-terracotta tint (lexicon & placement badges) >= ${AA}`, () => {
			const tint = mix(t['--fp-terracotta'], t['--fp-paper'], 12);
			expect(contrast(t['--fp-saffron-text'], tint)).toBeGreaterThanOrEqual(AA);
		});
	}

	it('outdoor sunlight prefers-contrast: more muted tokens exceed WCAG AAA (7:1) in both themes', () => {
		expect(contrast('#463d37', themes.light['--fp-canvas'])).toBeGreaterThanOrEqual(7);
		expect(contrast('#463d37', themes.light['--fp-paper'])).toBeGreaterThanOrEqual(7);
		expect(contrast('#cfc5b9', themes.dark['--fp-canvas'])).toBeGreaterThanOrEqual(7);
		expect(contrast('#cfc5b9', themes.dark['--fp-paper'])).toBeGreaterThanOrEqual(7);
	});

	it('maps every custom brand color utility used in src/ inside layout.css @theme inline', () => {
		const layoutCss = readFileSync(
			fileURLToPath(new URL('../../routes/layout.css', import.meta.url)),
			'utf8'
		);
		const mappedColors = new Set(
			[...layoutCss.matchAll(/--color-([a-z0-9-]+):/g)].map((m) => m[1])
		);
		const brandUtilityRe =
			/\b(?:bg|text|border|ring|fill|stroke)-(terracotta|ochre|seine|jaipur|saffron|sage|error)(?:-[a-z0-9-]+)?(?:\/\d+)?\b/g;

		const srcRoot = fileURLToPath(new URL('../..', import.meta.url));
		const missing: string[] = [];

		function walk(dir: string): void {
			for (const entry of readdirSync(dir, { withFileTypes: true })) {
				const full = path.join(dir, entry.name);
				if (entry.isDirectory()) {
					walk(full);
				} else if (entry.name.endsWith('.svelte') || entry.name.endsWith('.ts')) {
					const text = readFileSync(full, 'utf8');
					for (const match of text.matchAll(brandUtilityRe)) {
						const colorName = match[0]
							.replace(/^(?:bg|text|border|ring|fill|stroke)-/, '')
							.replace(/\/\d+$/, '');
						if (!mappedColors.has(colorName)) {
							missing.push(`${path.relative(srcRoot, full)}: ${match[0]} (--color-${colorName})`);
						}
					}
				}
			}
		}

		walk(srcRoot);
		expect(missing).toEqual([]);
	});
});
