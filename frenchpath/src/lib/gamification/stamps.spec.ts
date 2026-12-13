import { describe, expect, it } from 'vitest';
import { evaluatePassportStamps, type StampInputs } from './stamps';
import type { UnitSummary } from '$lib/content/schema';
import type { AssessmentRecord, ProgressRecord } from '$lib/db/schema';

const unit = (id: string, cefrLevel: UnitSummary['cefrLevel'], order: number): UnitSummary => ({
	id,
	cefrLevel,
	order,
	title: id,
	objective: 'obj'
});

const done = (
	lessonId: string,
	cefrLevel: ProgressRecord['cefrLevel'],
	score = 80
): ProgressRecord => ({
	lessonId,
	status: 'completed',
	score,
	attempts: 1,
	lastVisited: 1,
	cefrLevel
});

const exam = (assessmentId: string, refId: string, passed = true): AssessmentRecord => ({
	assessmentId,
	kind: 'delf_mock',
	refId,
	score: passed ? 75 : 40,
	completedAt: 1,
	xpAwarded: passed ? 100 : 0
});

const empty = (over: Partial<StampInputs> = {}): StampInputs => ({
	units: [
		unit('a1-unit-01', 'A1', 1),
		unit('a1-unit-02', 'A1', 2),
		unit('a2-unit-01', 'A2', 1),
		unit('b1-unit-01', 'B1', 1),
		unit('b2-unit-01', 'B2', 1),
		unit('c1-unit-01', 'C1', 1)
	],
	progress: [],
	assessments: [],
	longestStreak: 0,
	vocabCount: 0,
	cocoLevel: 1,
	...over
});

const earnedIds = (inputs: StampInputs) =>
	evaluatePassportStamps(inputs)
		.filter((s) => s.earned)
		.map((s) => s.id);

describe('evaluatePassportStamps', () => {
	it('returns 19 locked stamps for a brand-new learner', () => {
		const stamps = evaluatePassportStamps(empty());
		expect(stamps).toHaveLength(19);
		expect(stamps.every((s) => !s.earned)).toBe(true);
	});

	it('earns first_step and perfect_lesson from completed lesson scores', () => {
		expect(earnedIds(empty({ progress: [done('a1-unit-01', 'A1', 85)] }))).toEqual(['first_step']);
		expect(earnedIds(empty({ progress: [done('a1-unit-01', 'A1', 100)] }))).toEqual([
			'first_step',
			'perfect_lesson'
		]);
	});

	it('earns a city stamp only when every unit in that CEFR level is completed', () => {
		expect(earnedIds(empty({ progress: [done('a1-unit-01', 'A1')] }))).not.toContain(
			'city_marseille'
		);
		expect(
			earnedIds(empty({ progress: [done('a1-unit-01', 'A1'), done('a1-unit-02', 'A1')] }))
		).toContain('city_marseille');
		expect(earnedIds(empty({ progress: [done('b2-unit-01', 'B2')] }))).toContain('city_strasbourg');
		expect(earnedIds(empty({ progress: [done('c1-unit-01', 'C1')] }))).toContain('city_paris');
	});

	it('recognises passed DELF/DALF mock exams by both slug and assessmentId', () => {
		const passed = earnedIds(
			empty({
				assessments: [
					exam('delf_mock:a2', 'delf-a2', true),
					exam('delf_mock:b1', 'delf-b1', true),
					exam('delf_mock:b2', 'b2', true),
					exam('dalf_mock:c1', 'dalf-c1', true)
				]
			})
		);
		expect(passed).toEqual(['delf_a2', 'delf_b1', 'delf_b2', 'dalf_c1']);
	});

	it('ignores failed exams and counts passed checkpoints & milestones toward checkpoints_4', () => {
		const assessments: AssessmentRecord[] = [
			exam('delf_mock:a2', 'delf-a2', false),
			{
				assessmentId: 'checkpoint:g1',
				kind: 'unit_checkpoint',
				refId: 'g1',
				score: 80,
				completedAt: 1,
				xpAwarded: 50
			},
			{
				assessmentId: 'checkpoint:g2',
				kind: 'unit_checkpoint',
				refId: 'g2',
				score: 80,
				completedAt: 2,
				xpAwarded: 50
			},
			{
				assessmentId: 'checkpoint:g3',
				kind: 'unit_checkpoint',
				refId: 'g3',
				score: 80,
				completedAt: 3,
				xpAwarded: 50
			},
			{
				assessmentId: 'milestone:mA1',
				kind: 'cefr_milestone',
				refId: 'mA1',
				score: 80,
				completedAt: 4,
				xpAwarded: 100
			}
		];
		expect(earnedIds(empty({ assessments }))).toEqual(['checkpoints_4']);
	});

	it('awards streak, vocab and Coco level milestones at their thresholds', () => {
		expect(earnedIds(empty({ longestStreak: 30, vocabCount: 100, cocoLevel: 5 }))).toEqual([
			'streak_7',
			'streak_30',
			'vocab_100',
			'coco_5'
		]);
		expect(earnedIds(empty({ longestStreak: 100, vocabCount: 500, cocoLevel: 10 }))).toEqual([
			'streak_7',
			'streak_30',
			'streak_100',
			'vocab_100',
			'vocab_500',
			'coco_5',
			'coco_10'
		]);
	});
});
