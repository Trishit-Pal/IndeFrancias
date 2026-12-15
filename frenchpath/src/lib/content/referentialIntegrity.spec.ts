import { describe, it, expect, beforeEach } from 'vitest';
import { listUnitSummaries, loadUnit } from './loader';
import { exerciseSchema } from './schema';
import { CHECKPOINT_GATES } from '../lesson/gates';
import { completeLesson } from '../lesson/complete';
import { awardAssessmentXp } from '../assessment/checkpoint';
import { resetDatabase, statsRepo, assessmentsRepo } from '../db';
import { todayKey } from '../utils/date';
import { normalizeAnswer } from '../lesson/engine';
import { evaluateRubric } from '../lesson/rubric';
import { DELF_A2 } from '../../content/exams/delf-a2';
import { DELF_B1 } from '../../content/exams/delf-b1';
import { DELF_B2 } from '../../content/exams/delf-b2';
import { DALF_C1 } from '../../content/exams/dalf-c1';

describe('referential integrity across syllabus, gates, and mock exams', () => {
	it('every CHECKPOINT_GATES reference resolves to a real unit in the manifest', () => {
		const summaries = listUnitSummaries();
		const knownIds = new Set(summaries.map((u) => u.id));
		const seenGateIds = new Set<string>();

		for (const gate of CHECKPOINT_GATES) {
			expect(seenGateIds.has(gate.id), `duplicate gate ${gate.id}`).toBe(false);
			seenGateIds.add(gate.id);
			expect(knownIds.has(gate.afterUnitId), `${gate.id} afterUnitId ${gate.afterUnitId}`).toBe(
				true
			);
			expect(gate.unitIds.length, `${gate.id} unitIds`).toBeGreaterThan(0);
			for (const uid of gate.unitIds) {
				expect(knownIds.has(uid), `${gate.id} missing unit ${uid}`).toBe(true);
			}
		}
	});

	it.each([
		['DELF_A2', DELF_A2],
		['DELF_B1', DELF_B1],
		['DELF_B2', DELF_B2],
		['DALF_C1', DALF_C1]
	])('%s has all 4 skills and every objective item passes exerciseSchema', (_name, exam) => {
		const skills = new Set(exam.sections.map((s) => s.skill));
		expect(skills).toEqual(new Set(['listening', 'reading', 'writing', 'speaking']));

		const itemIds = new Set<string>();
		for (const section of exam.sections) {
			if ('items' in section) {
				expect(section.items.length).toBeGreaterThan(0);
				for (const item of section.items) {
					expect(itemIds.has(item.id), `duplicate item ${item.id}`).toBe(false);
					itemIds.add(item.id);
					expect(exerciseSchema.safeParse(item).success, `${item.id}`).toBe(true);
				}
			} else {
				expect(section.prompt.trim().length).toBeGreaterThan(0);
				expect(section.modelAnswer.trim().length).toBeGreaterThan(0);
				expect(section.rubric.length).toBeGreaterThan(0);
			}
		}
	});
});

describe('concurrent write serialization and malicious input safety', () => {
	beforeEach(async () => {
		await resetDatabase();
	});

	it('concurrent completeLesson calls award goal XP strictly once', async () => {
		const unit = await loadUnit('a1-unit-01');
		const now = new Date('2026-06-01T10:00:00Z');
		const [a, b] = await Promise.all([
			completeLesson(unit, { correct: 5, total: 5, score: 100 }, { now }),
			completeLesson(unit, { correct: 5, total: 5, score: 100 }, { now })
		]);

		expect(a.goalXp + b.goalXp).toBe(50);
		expect((await statsRepo.getStats(todayKey(now))).xp).toBe(50);
	});

	it('concurrent awardAssessmentXp calls award milestone XP strictly once', async () => {
		const [a, b] = await Promise.all([
			awardAssessmentXp('milestone:A1', 'cefr_milestone', 'mA1', 90, 120),
			awardAssessmentXp('milestone:A1', 'cefr_milestone', 'mA1', 90, 120)
		]);

		expect([a.awarded, b.awarded].filter(Boolean)).toHaveLength(1);
		expect(a.xp + b.xp).toBe(120);
		expect((await assessmentsRepo.getAssessment('milestone:A1'))?.xpAwarded).toBe(120);
	});

	it('normalizeAnswer and evaluateRubric safely handle XSS and SQLi payloads', () => {
		const payloads = [
			`<img src=x onerror=alert(1)>`,
			`'; DROP TABLE srsCards; --`,
			`<script>fetch('https://evil.example')</script>`,
			`${'a'.repeat(4000)}`
		];
		const ex = {
			type: 'cloze' as const,
			id: 'x1',
			text: 'Je {{}} français.',
			answer: 'parle',
			accept: ['parle'],
			rubricRules: [
				{
					id: 'r1',
					match: 'parler',
					hint: 'Conjugate parler',
					severity: 'gentle' as const
				}
			]
		};
		for (const payload of payloads) {
			expect(() => normalizeAnswer(payload)).not.toThrow();
			expect(() => evaluateRubric(payload, ex, 'hi')).not.toThrow();
		}
	});
});
