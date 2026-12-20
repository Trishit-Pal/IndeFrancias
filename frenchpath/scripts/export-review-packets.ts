/**
 * Exports reviewer-ready Markdown + CSV proofread packets to gitignored
 * `frenchpath/review-packets/` for:
 *   - CEFR lesson packs (A1–C1)
 *   - DELF/DALF mock exams (delf-a2, delf-b1, delf-b2, dalf-c1)
 *   - Beta Indic UI locales (messages/*.json vs en + hi references)
 *
 * Run from frenchpath/: `npm run content:export-review`
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { unitSchema, type Unit } from '../src/lib/content/schema';
import { BETA_LOCALES, NATIVE_LANGUAGES } from '../src/lib/i18n/languages';
import { DELF_A2 } from '../src/content/exams/delf-a2';
import { DELF_B1 } from '../src/content/exams/delf-b1';
import { DELF_B2 } from '../src/content/exams/delf-b2';
import { DALF_C1 } from '../src/content/exams/dalf-c1';
import type { MockExam } from '../src/lib/exam/types';

const OUT_DIR = resolve('review-packets');
const PACKS_DIR = resolve('src/content/packs');
const MESSAGES_DIR = resolve('messages');

function csvCell(value: unknown): string {
	const s = String(value ?? '').replace(/\r?\n/g, ' ');
	return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function writeCsv(file: string, headers: string[], rows: unknown[][]): void {
	const lines = [headers.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))];
	writeFileSync(file, lines.join('\n') + '\n', 'utf8');
}

function loadUnitsByLevel(): Map<string, Unit[]> {
	const byLevel = new Map<string, Unit[]>();
	const files = readdirSync(PACKS_DIR, { recursive: true })
		.map(String)
		.filter((f) => f.endsWith('.json'))
		.sort();
	for (const rel of files) {
		const unit = unitSchema.parse(JSON.parse(readFileSync(join(PACKS_DIR, rel), 'utf8')));
		const list = byLevel.get(unit.cefrLevel) ?? [];
		list.push(unit);
		byLevel.set(unit.cefrLevel, list);
	}
	for (const list of byLevel.values()) list.sort((a, b) => a.order - b.order);
	return byLevel;
}

function exportLevelPacket(level: string, units: Unit[]): void {
	const levelDir = join(OUT_DIR, 'french');
	mkdirSync(levelDir, { recursive: true });
	const md: string[] = [
		`# FrenchPath Proofread Packet — ${level}`,
		'',
		`Units: ${units.length}`,
		''
	];
	const csvRows: unknown[][] = [];

	for (const unit of units) {
		md.push(`## ${unit.id}: ${unit.title}`, '', `Objective: ${unit.objective}`, '');
		if (unit.bridge) {
			md.push(`### Bridge: ${unit.bridge.title}`, '', unit.bridge.body, '');
		}
		md.push('### Vocabulary Cards', '');
		for (const card of unit.cards) {
			md.push(
				`- **${card.id}** — ${card.french} (${card.gender}) [${card.ipa ?? ''}] — ${card.englishGloss ?? card.glosses?.en ?? ''}`
			);
			if (card.example) md.push(`  - Example: ${card.example.french}`);
			const glossRow = NATIVE_LANGUAGES.map((l) => `${l}: ${card.glosses?.[l] ?? ''}`).join(' | ');
			md.push(`  - Glosses: ${glossRow}`);
			csvRows.push([
				unit.id,
				'card',
				card.id,
				card.french,
				card.gender,
				card.ipa ?? '',
				card.example?.french ?? '',
				...NATIVE_LANGUAGES.map((l) => card.glosses?.[l] ?? '')
			]);
		}
		md.push('', '### Exercises', '');
		for (const ex of unit.exercises) {
			const prompt =
				'prompt' in ex
					? ex.prompt
					: 'text' in ex
						? ex.text
						: 'phrase' in ex
							? ex.phrase
							: 'audioText' in ex
								? ex.audioText
								: '';
			const answer =
				'answer' in ex
					? ex.answer
					: 'words' in ex
						? ex.words.join(' ')
						: 'modelAnswer' in ex
							? ex.modelAnswer
							: '';
			md.push(`- **${ex.id}** (${ex.type}) — ${prompt ?? ''} => ${answer}`);
			csvRows.push([
				unit.id,
				`exercise:${ex.type}`,
				ex.id,
				prompt ?? '',
				answer,
				'',
				ex.coachNote ?? '',
				...NATIVE_LANGUAGES.map(() => '')
			]);
		}
		md.push('');
	}

	writeFileSync(join(levelDir, `${level}.md`), md.join('\n'), 'utf8');
	writeCsv(
		join(levelDir, `${level}.csv`),
		[
			'unit_id',
			'kind',
			'item_id',
			'french_or_prompt',
			'gender_or_answer',
			'ipa',
			'example_or_coach',
			...NATIVE_LANGUAGES.map((l) => `gloss_${l}`)
		],
		csvRows
	);
}

function exportExamsPacket(exams: MockExam[]): void {
	const dir = join(OUT_DIR, 'exams');
	mkdirSync(dir, { recursive: true });
	const md: string[] = ['# FrenchPath Proofread Packet — DELF/DALF Mock Exams', ''];
	const csvRows: unknown[][] = [];

	for (const exam of exams) {
		md.push(`## ${exam.id}: ${exam.title} (${exam.level})`, '');
		for (const section of exam.sections) {
			md.push(
				`### ${section.skill} — ${section.title}`,
				'',
				`Instructions: ${section.instructions}`,
				''
			);
			if (section.skill === 'listening' || section.skill === 'reading') {
				for (const item of section.items) {
					const text =
						'audioText' in item
							? item.audioText
							: 'passage' in item
								? item.passage
								: 'prompt' in item
									? item.prompt
									: 'text' in item
										? item.text
										: '';
					const ans = 'answer' in item ? item.answer : '';
					md.push(`- **${item.id}** (${item.type}): ${text}`);
					csvRows.push([exam.id, section.skill, item.id, item.type, text, ans, '']);
				}
			} else {
				md.push(`- Prompt: ${section.prompt}`, `- Model answer: ${section.modelAnswer}`);
				csvRows.push([
					exam.id,
					section.skill,
					`${exam.id}-${section.skill}`,
					'productive',
					section.prompt,
					section.modelAnswer,
					section.rubric.join(' | ')
				]);
			}
			md.push('');
		}
	}

	writeFileSync(join(dir, 'mock-exams.md'), md.join('\n'), 'utf8');
	writeCsv(
		join(dir, 'mock-exams.csv'),
		['exam_id', 'skill', 'item_id', 'type', 'prompt_or_text', 'answer_or_model', 'rubric'],
		csvRows
	);
}

function exportLocalePackets(): void {
	const dir = join(OUT_DIR, 'locales');
	mkdirSync(dir, { recursive: true });
	const en = JSON.parse(readFileSync(join(MESSAGES_DIR, 'en.json'), 'utf8')) as Record<
		string,
		string
	>;
	const hi = JSON.parse(readFileSync(join(MESSAGES_DIR, 'hi.json'), 'utf8')) as Record<
		string,
		string
	>;
	const keys = Object.keys(en)
		.filter((k) => !k.startsWith('$'))
		.sort();

	for (const locale of BETA_LOCALES) {
		const target = JSON.parse(readFileSync(join(MESSAGES_DIR, `${locale}.json`), 'utf8')) as Record<
			string,
			string
		>;
		const md: string[] = [
			`# FrenchPath UI Translation Review — ${locale}`,
			'',
			`Keys: ${keys.length}`,
			'',
			'| Key | English | Hindi | Target | Status |',
			'|---|---|---|---|---|'
		];
		const rows: unknown[][] = [];
		for (const key of keys) {
			const val = target[key] ?? '';
			md.push(`| \`${key}\` | ${en[key]} | ${hi[key] ?? ''} | ${val} | pending |`);
			rows.push([key, en[key], hi[key] ?? '', val, 'pending', '']);
		}
		writeFileSync(join(dir, `${locale}.md`), md.join('\n') + '\n', 'utf8');
		writeCsv(
			join(dir, `${locale}.csv`),
			['key', 'en', 'hi', locale, 'status', 'suggested_fix'],
			rows
		);
	}
}

function main(): void {
	mkdirSync(OUT_DIR, { recursive: true });
	const byLevel = loadUnitsByLevel();
	for (const [level, units] of byLevel) exportLevelPacket(level, units);
	exportExamsPacket([DELF_A2, DELF_B1, DELF_B2, DALF_C1]);
	exportLocalePackets();
	console.log(
		`Exported review packets to ${OUT_DIR}: ${byLevel.size} CEFR levels, 4 mock exams, ${BETA_LOCALES.length} beta UI locales.`
	);
}

main();
