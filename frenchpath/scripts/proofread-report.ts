/**
 * Automated French content QA flags for human proof-readers.
 * Exits non-zero when any issue is found.
 *
 *   npm run content:proofread              # all 58 units + 4 mock exams
 *   npm run content:proofread:launch       # A1/A2 only — CI launch gate (--launch)
 *
 * See docs/content-curation.md for launch vs full scope.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { unitSchema, type Unit, type Exercise } from '../src/lib/content/schema';
import { containsIndicScript, NATIVE_LANGS, validateGlossScripts } from './lib/regionalGloss';
import { DELF_A2 } from '../src/content/exams/delf-a2';
import { DELF_B1 } from '../src/content/exams/delf-b1';
import { DELF_B2 } from '../src/content/exams/delf-b2';
import { DALF_C1 } from '../src/content/exams/dalf-c1';
import type { MockExam } from '../src/lib/exam/types';

const PACKS_DIR = resolve('src/content/packs');
/** English function words that should not appear in French vocabulary fields. */
const ENGLISH_IN_FRENCH = /\b(the|hello|goodbye)\b/i;
/** Template-seeding artifacts that must be replaced before full proofread passes. */
const TEMPLATE_MARKERS =
	/key idea:|essential for priya|arjun prefers|ignore grammar entirely|only numbers, never verbs/i;
const EMOJI_RE = /\p{Extended_Pictographic}/u;

function packFiles(): string[] {
	return readdirSync(PACKS_DIR, { recursive: true })
		.map(String)
		.filter((f) => f.endsWith('.json'))
		.map((f) => join(PACKS_DIR, f));
}

function frenchStringsFromExercise(ex: Exercise): string[] {
	const out: string[] = [];
	switch (ex.type) {
		case 'cloze':
			out.push(ex.answer, ...ex.accept);
			break;
		case 'dictation':
			out.push(ex.answer, ...ex.accept);
			break;
		case 'translation':
			if (ex.direction === 'en-fr') out.push(ex.answer, ...ex.accept);
			break;
		case 'reorder':
			out.push(...ex.words);
			break;
		case 'conjugation':
			out.push(ex.answer, ...ex.accept);
			break;
		case 'matching':
			for (const p of ex.pairs) out.push(p.left);
			break;
		case 'gender':
			out.push(ex.noun);
			break;
	}
	return out.filter(Boolean);
}

function checkUnit(unit: Unit, file: string, launchOnly: boolean): string[] {
	const issues: string[] = [];
	const cardIds = new Map<string, number>();

	if (!launchOnly && unit.bridge) {
		if (
			TEMPLATE_MARKERS.test(unit.bridge.body) ||
			(unit.bridge.quiz && unit.bridge.quiz.options.some((o) => TEMPLATE_MARKERS.test(o)))
		) {
			issues.push(`${file}: bridge contains template placeholder text`);
		}
	}

	for (const card of unit.cards) {
		cardIds.set(card.id, (cardIds.get(card.id) ?? 0) + 1);
		if (ENGLISH_IN_FRENCH.test(card.french)) {
			issues.push(`${file}: card ${card.id} — English in french field: "${card.french}"`);
		}
		if (containsIndicScript(card.french)) {
			issues.push(`${file}: card ${card.id} — Indic script in french field: "${card.french}"`);
		}
		if (card.glosses) {
			issues.push(...validateGlossScripts(card.glosses, `${file}: card ${card.id}`));
			if (!launchOnly) {
				for (const lang of NATIVE_LANGS) {
					const val = card.glosses[lang];
					if (val && TEMPLATE_MARKERS.test(val)) {
						issues.push(`${file}: card ${card.id}: glosses.${lang} contains template text`);
					}
				}
			}
		} else if (!launchOnly) {
			issues.push(`${file}: card ${card.id}: missing 12-locale glosses{}`);
		}
		if (card.example?.glosses) {
			issues.push(
				...validateGlossScripts(card.example.glosses, `${file}: card ${card.id} example`)
			);
			if (!launchOnly) {
				for (const lang of NATIVE_LANGS) {
					const val = card.example.glosses[lang];
					if (val && TEMPLATE_MARKERS.test(val)) {
						issues.push(`${file}: card ${card.id} example: glosses.${lang} contains template text`);
					}
				}
			}
		} else if (card.example && !launchOnly) {
			issues.push(`${file}: card ${card.id} example: missing 12-locale glosses{}`);
		}
	}

	for (const [id, count] of cardIds) {
		if (count > 1) issues.push(`${file}: duplicate card id "${id}" (${count}×)`);
	}

	for (const ex of unit.exercises) {
		for (const field of frenchStringsFromExercise(ex)) {
			if (ENGLISH_IN_FRENCH.test(field)) {
				issues.push(
					`${file}: exercise ${ex.id} — English in French answer/content: "${field.slice(0, 60)}"`
				);
			}
			if (containsIndicScript(field)) {
				issues.push(
					`${file}: exercise ${ex.id} — Indic script in French field: "${field.slice(0, 60)}"`
				);
			}
		}
	}

	return issues;
}

function checkExam(exam: MockExam): string[] {
	const issues: string[] = [];
	for (const section of exam.sections) {
		if (EMOJI_RE.test(section.instructions)) {
			issues.push(`exam ${exam.id} (${section.skill}): raw emoji in instructions`);
		}
		if (section.skill === 'listening') {
			if (section.items.length < 3) {
				issues.push(
					`exam ${exam.id} (listening): only ${section.items.length} item(s) (recommend >= 3)`
				);
			}
			for (const item of section.items) {
				if ((item.type === 'listening' || item.type === 'dictation') && item.accept.length === 0) {
					issues.push(`exam ${exam.id} ${item.id}: empty accept[] on transcription item`);
				}
			}
		}
		if (section.skill === 'reading') {
			const totalQuestions = section.items.reduce(
				(sum, it) => sum + (it.type === 'reading' ? it.questions.length : 1),
				0
			);
			if (totalQuestions < 3) {
				issues.push(
					`exam ${exam.id} (reading): only ${totalQuestions} question(s) (recommend >= 3)`
				);
			}
		}
	}
	return issues;
}

function main() {
	const launchOnly = process.argv.includes('--launch');
	const files = packFiles().filter((file) => {
		if (!launchOnly) return true;
		return /[\\/]packs[\\/](a1|a2)[\\/]/i.test(file);
	});
	const allIssues: string[] = [];

	for (const file of files) {
		const parsed = unitSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
		if (!parsed.success) {
			allIssues.push(`${file}: invalid unit schema`);
			continue;
		}
		allIssues.push(...checkUnit(parsed.data, file, launchOnly));
	}

	if (!launchOnly) {
		for (const exam of [DELF_A2, DELF_B1, DELF_B2, DALF_C1]) {
			allIssues.push(...checkExam(exam));
		}
	}

	if (allIssues.length > 0) {
		const scope = launchOnly ? 'launch (A1/A2)' : 'full';
		console.error(`Proofread report (${scope}): ${allIssues.length} flag(s)\n`);
		for (const issue of allIssues) console.error(`  • ${issue}`);
		process.exit(1);
	}

	console.log(`Proofread OK — ${files.length} unit(s), no flags.`);
}

main();
