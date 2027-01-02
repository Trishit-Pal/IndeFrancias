/**
 * Validates every committed content pack against the zod schema and regenerates
 * src/content/manifest.json from them. Runs without Vite (plain fs), so it works
 * in CI and pre-commit. Exits non-zero on any problem.
 *
 *   npm run content:validate
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import {
	exerciseSchema,
	unitSchema,
	unitSummarySchema,
	type Manifest,
	type Unit
} from '../src/lib/content/schema';
import { DELF_A2 } from '../src/content/exams/delf-a2';
import { DELF_B1 } from '../src/content/exams/delf-b1';
import { DELF_B2 } from '../src/content/exams/delf-b2';
import { DALF_C1 } from '../src/content/exams/dalf-c1';
import type { MockExam } from '../src/lib/exam/types';

const PACKS_DIR = resolve('src/content/packs');
const MANIFEST_PATH = resolve('src/content/manifest.json');
const PLACEMENT_PATH = resolve('src/lib/assessment/placement.ts');
const LEVEL_ORDER = ['A1', 'A2', 'B1', 'B2', 'C1'];
const OBJECTIVE_TYPES = new Set(['mcq', 'conjugation', 'gender', 'cloze', 'reorder', 'matching']);
const EMOJI_RE = /\p{Extended_Pictographic}/u;

const norm = (s: string) =>
	s
		.toLowerCase()
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/[\u2018\u2019]/g, "'")
		.replace(/[^a-z0-9']+/g, ' ')
		.trim();

function packFiles(): string[] {
	return readdirSync(PACKS_DIR, { recursive: true })
		.map(String)
		.filter((f) => f.endsWith('.json'))
		.map((f) => join(PACKS_DIR, f));
}

function readPlacementAnchorIds(): string[] {
	const src = readFileSync(PLACEMENT_PATH, 'utf8');
	const block = src.match(/PLACEMENT_UNIT_IDS[\s\S]*?=\s*\{([\s\S]*?)\};/)?.[1] ?? '';
	return [...block.matchAll(/'([a-z]\d-unit-\d+)'/g)].map((m) => m[1]!);
}

function checkUniqueOptions(options: string[], answerIndex: number, label: string): string[] {
	const errs: string[] = [];
	if (answerIndex < 0 || answerIndex >= options.length) {
		errs.push(`${label}: answerIndex ${answerIndex} out of bounds for ${options.length} options`);
	}
	const seen = new Set<string>();
	for (const opt of options) {
		const key = norm(opt);
		if (seen.has(key)) errs.push(`${label}: duplicate option "${opt}"`);
		seen.add(key);
	}
	return errs;
}

function validateExam(exam: MockExam): string[] {
	const errs: string[] = [];
	const seenIds = new Set<string>();
	if (exam.sections.length === 0) {
		errs.push(`exam ${exam.id}: has no sections`);
		return errs;
	}
	for (const section of exam.sections) {
		if (EMOJI_RE.test(section.instructions)) {
			errs.push(`exam ${exam.id} (${section.skill}): raw emoji in instructions`);
		}
		if (section.skill === 'listening' || section.skill === 'reading') {
			if (section.items.length === 0) {
				errs.push(`exam ${exam.id} (${section.skill}): has no items`);
			}
			for (const item of section.items) {
				const parsedItem = exerciseSchema.safeParse(item);
				if (!parsedItem.success) {
					errs.push(
						`exam ${exam.id} ${item.id}: invalid exercise schema (${parsedItem.error.issues.map((i) => i.message).join('; ')})`
					);
					continue;
				}
				if (seenIds.has(item.id)) errs.push(`exam ${exam.id}: duplicate item id "${item.id}"`);
				seenIds.add(item.id);
				if (item.type === 'mcq') {
					errs.push(
						...checkUniqueOptions(item.options, item.answerIndex, `exam ${exam.id} ${item.id}`)
					);
				} else if (item.type === 'reading') {
					for (const [qi, q] of item.questions.entries()) {
						errs.push(
							...checkUniqueOptions(
								q.options,
								q.answerIndex,
								`exam ${exam.id} ${item.id} q${qi + 1}`
							)
						);
					}
				} else if (item.type === 'cloze') {
					if (!item.text.includes('{{}}')) {
						errs.push(`exam ${exam.id} ${item.id}: cloze text missing {{}}`);
					}
					if (item.accept.length > 0 && !item.accept.some((a) => norm(a) === norm(item.answer))) {
						errs.push(
							`exam ${exam.id} ${item.id}: cloze accept[] does not cover answer "${item.answer}"`
						);
					}
				} else if (
					item.type === 'reorder' &&
					(item.words.length < 2 || item.words.some((w) => !w.trim()))
				) {
					errs.push(`exam ${exam.id} ${item.id}: reorder words must contain >=2 non-blank tiles`);
				}
			}
		} else if (
			!section.prompt.trim() ||
			!section.modelAnswer.trim() ||
			section.rubric.length === 0
		) {
			errs.push(`exam ${exam.id} (${section.skill}): incomplete productive section`);
		}
	}
	return errs;
}

function main() {
	const files = packFiles();
	const errors: string[] = [];
	const summaries: Manifest = [];
	const unitsById = new Map<string, Unit>();

	for (const file of files) {
		const result = unitSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
		if (!result.success) {
			errors.push(
				`${file}\n  ${result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n  ')}`
			);
			continue;
		}
		const unit = result.data;
		unitsById.set(unit.id, unit);

		// Cross-reference: every exercise.cardId must point at a real card, and coachNote must not be mid-word truncated.
		const cardIds = new Set(unit.cards.map((c) => c.id));
		const exIds = new Set<string>();
		if (unit.bridge?.quiz) {
			errors.push(
				...checkUniqueOptions(
					unit.bridge.quiz.options,
					unit.bridge.quiz.answerIndex,
					`${file}\n  bridge.quiz`
				)
			);
		}
		for (const ex of unit.exercises) {
			if (exIds.has(ex.id)) {
				errors.push(`${file}\n  duplicate exercise id "${ex.id}"`);
			}
			exIds.add(ex.id);
			if (ex.cardId && !cardIds.has(ex.cardId)) {
				errors.push(`${file}\n  exercise ${ex.id}: cardId "${ex.cardId}" not found in cards`);
			}
			if (ex.type === 'cloze') {
				if (!ex.text.includes('{{}}')) {
					errors.push(`${file}\n  exercise ${ex.id}: cloze missing {{}}`);
				}
				if (ex.accept.length > 0 && !ex.accept.some((a) => norm(a) === norm(ex.answer))) {
					errors.push(
						`${file}\n  exercise ${ex.id}: cloze accept[] does not cover answer "${ex.answer}"`
					);
				}
			} else if (ex.type === 'reorder') {
				if (ex.words.length < 2 || ex.words.some((w) => !w.trim())) {
					errors.push(
						`${file}\n  exercise ${ex.id}: reorder words must contain >=2 non-blank tiles`
					);
				}
			} else if (ex.type === 'mcq') {
				errors.push(
					...checkUniqueOptions(ex.options, ex.answerIndex, `${file}\n  exercise ${ex.id}`)
				);
			} else if (ex.type === 'reading') {
				for (const [qi, q] of ex.questions.entries()) {
					errors.push(
						...checkUniqueOptions(
							q.options,
							q.answerIndex,
							`${file}\n  exercise ${ex.id} q${qi + 1}`
						)
					);
				}
			}
			if (
				'coachNote' in ex &&
				typeof ex.coachNote === 'string' &&
				ex.coachNote.length === 120 &&
				!/[.!?)]$/.test(ex.coachNote)
			) {
				errors.push(`${file}\n  exercise ${ex.id}: coachNote appears truncated at 120 chars`);
			}
		}

		summaries.push(
			unitSummarySchema.parse({
				id: unit.id,
				cefrLevel: unit.cefrLevel,
				order: unit.order,
				title: unit.title,
				objective: unit.objective,
				cardCount: unit.cards.length
			})
		);
	}

	// Verify /placement anchor units still exist and yield at least one objective non-audio exercise.
	const anchorIds = readPlacementAnchorIds();
	if (anchorIds.length !== 12) {
		errors.push(`placement.ts: expected 12 anchor unit IDs, found ${anchorIds.length}`);
	}
	for (const anchorId of anchorIds) {
		const unit = unitsById.get(anchorId);
		if (!unit) {
			errors.push(`placement anchor "${anchorId}" missing from packs`);
			continue;
		}
		if (!unit.exercises.some((ex) => OBJECTIVE_TYPES.has(ex.type))) {
			errors.push(`placement anchor "${anchorId}" has no objective non-audio exercise`);
		}
	}

	// Validate the 4 DELF/DALF mock exams alongside lesson packs.
	const exams: MockExam[] = [DELF_A2, DELF_B1, DELF_B2, DALF_C1];
	for (const exam of exams) errors.push(...validateExam(exam));

	if (errors.length > 0) {
		console.error(`Content validation FAILED (${errors.length} problem(s)):\n`);
		console.error(errors.join('\n\n'));
		process.exit(1);
	}

	summaries.sort((a, b) =>
		a.cefrLevel === b.cefrLevel
			? a.order - b.order
			: LEVEL_ORDER.indexOf(a.cefrLevel) - LEVEL_ORDER.indexOf(b.cefrLevel)
	);
	writeFileSync(MANIFEST_PATH, JSON.stringify(summaries, null, '\t') + '\n');

	console.log(
		`Validated ${files.length} unit(s), ${exams.length} mock exam(s), and ${anchorIds.length} placement anchor(s). Manifest regenerated with ${summaries.length} entries.`
	);
}

main();
