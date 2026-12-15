import type { UnitSummary } from '$lib/content/schema';
import type { AssessmentRecord, CefrLevel, ProgressRecord } from '$lib/db/schema';
import type { IconName } from '$lib/components/icons';

export type StampId =
	| 'first_step'
	| 'streak_7'
	| 'streak_30'
	| 'streak_100'
	| 'perfect_lesson'
	| 'city_marseille'
	| 'city_lyon'
	| 'city_bordeaux'
	| 'city_strasbourg'
	| 'city_paris'
	| 'checkpoints_4'
	| 'delf_a2'
	| 'delf_b1'
	| 'delf_b2'
	| 'dalf_c1'
	| 'vocab_100'
	| 'vocab_500'
	| 'coco_5'
	| 'coco_10';

export type CityGlyph = 'marseille' | 'lyon' | 'bordeaux' | 'strasbourg' | 'paris';

export interface PassportStamp {
	id: StampId;
	icon?: IconName;
	cityGlyph?: CityGlyph;
	tint: string;
	earned: boolean;
}

export interface StampInputs {
	units: readonly UnitSummary[];
	progress: readonly ProgressRecord[];
	assessments: readonly AssessmentRecord[];
	longestStreak: number;
	vocabCount: number;
	cocoLevel: number;
}

function cityCompleted(
	level: CefrLevel,
	units: readonly UnitSummary[],
	completedIds: ReadonlySet<string>
): boolean {
	const inLevel = units.filter((u) => u.cefrLevel === level);
	return inLevel.length > 0 && inLevel.every((u) => completedIds.has(u.id));
}

function hasPassedMock(
	assessments: readonly AssessmentRecord[],
	assessmentId: string,
	refIds: readonly string[]
): boolean {
	return assessments.some(
		(a) =>
			a.xpAwarded > 0 &&
			a.kind === 'delf_mock' &&
			(a.assessmentId === assessmentId || refIds.includes(a.refId))
	);
}

/**
 * Derives the learner's travel-journal stamps purely from existing IndexedDB stores.
 * No extra storage or bonus XP is written.
 */
export function evaluatePassportStamps(input: StampInputs): PassportStamp[] {
	const completed = input.progress.filter((p) => p.status === 'completed');
	const completedIds = new Set(completed.map((p) => p.lessonId));
	const hasPerfect = completed.some((p) => p.score >= 100);
	const passedCheckpoints = input.assessments.filter(
		(a) => a.xpAwarded > 0 && (a.kind === 'unit_checkpoint' || a.kind === 'cefr_milestone')
	).length;

	return [
		{
			id: 'first_step',
			icon: 'compass',
			tint: 'var(--fp-sage)',
			earned: completedIds.size >= 1
		},
		{
			id: 'perfect_lesson',
			icon: 'spark',
			tint: 'var(--fp-saffron)',
			earned: hasPerfect
		},
		{
			id: 'streak_7',
			icon: 'flame',
			tint: 'var(--fp-saffron)',
			earned: input.longestStreak >= 7
		},
		{
			id: 'streak_30',
			icon: 'flame',
			tint: 'var(--fp-terracotta)',
			earned: input.longestStreak >= 30
		},
		{
			id: 'streak_100',
			icon: 'flame',
			tint: 'var(--fp-jaipur)',
			earned: input.longestStreak >= 100
		},
		{
			id: 'city_marseille',
			cityGlyph: 'marseille',
			tint: 'var(--fp-sage)',
			earned: cityCompleted('A1', input.units, completedIds)
		},
		{
			id: 'city_lyon',
			cityGlyph: 'lyon',
			tint: 'var(--fp-jaipur)',
			earned: cityCompleted('A2', input.units, completedIds)
		},
		{
			id: 'city_bordeaux',
			cityGlyph: 'bordeaux',
			tint: 'var(--fp-saffron)',
			earned: cityCompleted('B1', input.units, completedIds)
		},
		{
			id: 'city_strasbourg',
			cityGlyph: 'strasbourg',
			tint: 'var(--fp-seine)',
			earned: cityCompleted('B2', input.units, completedIds)
		},
		{
			id: 'city_paris',
			cityGlyph: 'paris',
			tint: 'var(--fp-terracotta)',
			earned: cityCompleted('C1', input.units, completedIds)
		},
		{
			id: 'checkpoints_4',
			icon: 'stamp',
			tint: 'var(--fp-seine)',
			earned: passedCheckpoints >= 4
		},
		{
			id: 'delf_a2',
			icon: 'award',
			tint: 'var(--fp-sage)',
			earned: hasPassedMock(input.assessments, 'delf_mock:a2', ['delf-a2', 'a2'])
		},
		{
			id: 'delf_b1',
			icon: 'award',
			tint: 'var(--fp-saffron)',
			earned: hasPassedMock(input.assessments, 'delf_mock:b1', ['delf-b1', 'b1'])
		},
		{
			id: 'delf_b2',
			icon: 'award',
			tint: 'var(--fp-seine)',
			earned: hasPassedMock(input.assessments, 'delf_mock:b2', ['delf-b2', 'b2'])
		},
		{
			id: 'dalf_c1',
			icon: 'award',
			tint: 'var(--fp-jaipur)',
			earned: hasPassedMock(input.assessments, 'dalf_mock:c1', ['dalf-c1', 'c1'])
		},
		{
			id: 'vocab_100',
			icon: 'cards',
			tint: 'var(--fp-seine)',
			earned: input.vocabCount >= 100
		},
		{
			id: 'vocab_500',
			icon: 'cards',
			tint: 'var(--fp-jaipur)',
			earned: input.vocabCount >= 500
		},
		{
			id: 'coco_5',
			icon: 'stamp',
			tint: 'var(--fp-saffron)',
			earned: input.cocoLevel >= 5
		},
		{
			id: 'coco_10',
			icon: 'stamp',
			tint: 'var(--fp-terracotta)',
			earned: input.cocoLevel >= 10
		}
	];
}
