import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BETA_LEVELS } from '../src/lib/content/schema';
import { LANGUAGES } from '../src/lib/i18n/languages';

const here = dirname(fileURLToPath(import.meta.url)); // frenchpath/scripts
const frenchpathRoot = resolve(here, '..'); // frenchpath/
const repoRoot = resolve(frenchpathRoot, '..'); // repo root
const specPath = join(repoRoot, 'docs', 'spec', 'SPEC.md');
const signoffPath = join(repoRoot, 'docs', 'proofread-signoff.json');
const specDir = dirname(specPath);

const REQUIRED_SECTIONS = [
	'## §1 Vision & positioning',
	'## §2 Personas, JTBD & decision rule',
	'## §3 Invariants (the constitution)',
	'## §4 Capability Map',
	'## §5 Architecture overview',
	'## §6 Domain module index',
	'## §7 Decision log (ADR index)',
	'## §8 Roadmap & milestones',
	'## §9 Glossary',
	'## §10 Spec maintenance protocol',
	'## §11 Revision log'
];

const errors: string[] = [];
const spec = readFileSync(specPath, 'utf8');

// 1. Required sections present
for (const s of REQUIRED_SECTIONS) {
	if (!spec.includes(s)) errors.push(`Missing section heading: ${s}`);
}

// 2. Capability "Key file" anchors resolve (paths in `frenchpath/...` backticks)
const fileAnchors = [...spec.matchAll(/`(frenchpath\/[^`]+)`/g)].map((m) => m[1]);
for (const rel of [...new Set(fileAnchors)]) {
	if (!existsSync(join(repoRoot, rel))) errors.push(`Capability Key file does not exist: ${rel}`);
}

// 3. Relative markdown links resolve (../ or ./ targets, relative to docs/spec/)
const links = [...spec.matchAll(/\]\((\.\.?\/[^)#]+)(?:#[^)]*)?\)/g)].map((m) => m[1]);
for (const link of [...new Set(links)]) {
	if (!existsSync(resolve(specDir, link))) errors.push(`Broken appendix link: ${link}`);
}

// 4. Invariant 5: no CEFR level or beta Indic UI locale may drop its beta flag without sign-off
if (!existsSync(signoffPath)) {
	errors.push('Missing docs/proofread-signoff.json');
} else {
	const signoff = JSON.parse(readFileSync(signoffPath, 'utf8')) as {
		cefrLevels: Record<
			string,
			{ status: string; reviewer: string | null; signedAt: string | null }
		>;
		mockExams?: Record<
			string,
			{ status: string; reviewer: string | null; signedAt: string | null }
		>;
		uiLocales: Record<string, { status: string; reviewer: string | null; signedAt: string | null }>;
	};
	const VALID_STATUSES = new Set(['pending', 'signed_off']);
	const NON_BETA_BASELINE_LOCALES = new Set(['en', 'hi', 'hinglish']);
	for (const level of ['A1', 'A2', 'B1', 'B2', 'C1'] as const) {
		const rec = signoff.cefrLevels?.[level];
		if (!rec || !VALID_STATUSES.has(rec.status)) {
			errors.push(`proofread-signoff.json missing or invalid cefrLevels.${level}`);
		} else if (
			!BETA_LEVELS.has(level) &&
			(rec.status !== 'signed_off' || !rec.reviewer || !rec.signedAt)
		) {
			errors.push(
				`Invariant 5 violation: ${level} removed from BETA_LEVELS without signed_off record`
			);
		}
	}
	for (const examId of ['delf-a2', 'delf-b1', 'delf-b2', 'dalf-c1'] as const) {
		const rec = signoff.mockExams?.[examId];
		if (!rec || !VALID_STATUSES.has(rec.status)) {
			errors.push(`proofread-signoff.json missing or invalid mockExams.${examId}`);
		} else if (rec.status === 'signed_off' && (!rec.reviewer || !rec.signedAt)) {
			errors.push(`proofread-signoff.json mockExams.${examId} signed_off without reviewer/date`);
		}
	}
	for (const [code, info] of Object.entries(LANGUAGES)) {
		if (NON_BETA_BASELINE_LOCALES.has(code)) continue;
		const rec = signoff.uiLocales?.[code];
		if (!rec || !VALID_STATUSES.has(rec.status)) {
			errors.push(`proofread-signoff.json missing or invalid uiLocales.${code}`);
		} else if (!info.beta && (rec.status !== 'signed_off' || !rec.reviewer || !rec.signedAt)) {
			errors.push(
				`Invariant 5 violation: UI locale ${code} graduated from beta without signed_off record`
			);
		}
	}
}

if (errors.length) {
	console.error(`spec:validate FAILED (${errors.length})`);
	for (const e of errors) console.error('  - ' + e);
	process.exit(1);
}
console.log(
	`spec:validate OK — ${REQUIRED_SECTIONS.length} sections, ${new Set(fileAnchors).size} file anchors, ${new Set(links).size} links verified`
);
