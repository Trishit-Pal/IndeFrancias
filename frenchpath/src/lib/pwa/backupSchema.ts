// src/lib/pwa/backupSchema.ts
// Validates backup files at the import boundary. Dates are stored as ISO
// strings in the JSON payload and revived to Date objects on write.
import { z } from 'zod';
import { NATIVE_LANGUAGES, UI_LANGUAGES } from '../i18n/languages';

// ts-fsrs 5 generatorParameters().w length; optimizer.ts rejects any other length.
const FSRS_WEIGHT_COUNT = 21;

const cefr = z.enum(['A1', 'A2', 'B1', 'B2', 'C1']);
const skill = z.enum(['listening', 'reading', 'spokenInteraction', 'spokenProduction', 'writing']);

const nativeLanguage = z.enum(NATIVE_LANGUAGES);
const learningGoal = z.enum(['travel', 'delf_a2', 'delf_b2', 'work', 'heritage', 'general']);
const dailyGoalPreset = z.enum(['casual', 'regular', 'intense']);
const celebrationLevel = z.enum(['full', 'minimal']);
const difficultyTier = z.enum(['easy', 'regular', 'hard']);

// Ceilings are far above any real device's data but finite, so a crafted file cannot
// exhaust memory or storage inside the size cap. Raise them in code review, not silently.
const MAX_ID_LENGTH = 128;
const MAX_VOICE_LENGTH = 256;
const MAX_DATE_TEXT_LENGTH = 64;
const MAX_ANSWER_LENGTH = 512;
const MAX_RUBRIC_RULES = 20;
const MAX_ROWS = {
	skillProfile: 10, // 5 CEFR skills
	progress: 500, // 58 units today
	assessments: 500,
	mistakes: 2_000,
	practiceProgress: 5_000,
	srsCards: 20_000,
	stats: 20_000, // ~54 years of daily rows
	reviewLog: 500_000,
	celebratedMilestones: 50,
	confidenceSnapshots: 100
} as const;

const id = () => z.string().min(1).max(MAX_ID_LENGTH);

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_EPOCH_MS = 8_640_000_000_000_000;

function isValidDateKey(value: string): boolean {
	if (!DATE_KEY_RE.test(value)) return false;
	const [y, m, d] = value.split('-').map(Number);
	const dt = new Date(Date.UTC(y!, m! - 1, d!));
	return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d;
}

const dateKeySchema = z.string().refine(isValidDateKey, 'Invalid calendar date key');
const epochMsSchema = z.number().finite().min(0).max(MAX_EPOCH_MS);

function uniqueBy<T>(items: readonly T[], keyOf: (item: T) => string): boolean {
	const seen = new Set<string>();
	for (const item of items) {
		const k = keyOf(item);
		if (seen.has(k)) return false;
		seen.add(k);
	}
	return true;
}

export const settingsSchema = z.object({
	// A newer version may add languages; an unknown one must not make the whole file "corrupt".
	uiLanguage: z.enum(UI_LANGUAGES).catch('en'),
	targetRetention: z.number().min(0.7).max(0.99),
	dailyGoalXp: z.number().finite().min(0),
	ttsVoice: z.string().max(MAX_VOICE_LENGTH).nullable(),
	audioSpeed: z.number().finite().min(0.5).max(2.5),
	theme: z.enum(['light', 'dark', 'system']),
	reduceMotion: z.boolean(),
	persistGranted: z.boolean(),
	onboarded: z.boolean(),
	nativeLanguage: nativeLanguage.optional().catch(undefined),
	learningGoal: learningGoal.optional(),
	targetExamDate: z.string().max(MAX_DATE_TEXT_LENGTH).nullable().optional(),
	dailyGoalPreset: dailyGoalPreset.optional(),
	showFrenchTips: z.boolean().optional(),
	celebrationLevel: celebrationLevel.optional(),
	syncEnabled: z.boolean().optional(),
	revisionNotifications: z.boolean().optional(),
	difficultyTier: difficultyTier.optional(),
	celebratedMilestones: z
		.array(z.number().int().min(0))
		.max(MAX_ROWS.celebratedMilestones)
		.optional(),
	confidenceSnapshots: z
		.array(
			z.object({
				unitId: id(),
				index: z.number().int().min(0),
				choice: z.enum(['low', 'ok', 'high'])
			})
		)
		.max(MAX_ROWS.confidenceSnapshots)
		.optional(),
	fsrsWeights: z.array(z.number().finite()).length(FSRS_WEIGHT_COUNT).nullable().optional(),
	fsrsOptimizedAt: epochMsSchema.nullable().optional(),
	fsrsOptimizedReviewCount: z.number().int().min(0).optional(),
	updateCheckEnabled: z.boolean().optional(),
	lastExportAt: z.string().max(MAX_DATE_TEXT_LENGTH).nullable().optional(),
	placedLevel: cefr.optional()
});

export const progressSchema = z.object({
	lessonId: id(),
	status: z.enum(['locked', 'available', 'completed']),
	score: z.number().finite().min(0).max(100),
	attempts: z.number().int().min(0),
	lastVisited: epochMsSchema,
	cefrLevel: cefr,
	bestCorrect: z.number().int().min(0).optional()
});

export const srsCardSchema = z
	.object({
		cardId: id(),
		contentId: id(),
		cefrLevel: cefr,
		skill,
		due: z.iso.datetime(),
		stability: z.number().finite().min(0),
		difficulty: z.number().finite().min(0).max(10),
		elapsed_days: z.number().finite().min(0),
		scheduled_days: z.number().finite().min(0),
		learning_steps: z.number().int().min(0),
		reps: z.number().int().min(0),
		lapses: z.number().int().min(0),
		state: z.number().int().min(0).max(3),
		last_review: z.iso.datetime().optional(),
		lastGrade: z.number().int().min(1).max(4).optional(),
		schedulerVersion: z.string().min(1)
	})
	.refine(
		(c) => (c.difficulty === 0 && c.stability === 0) || (c.difficulty >= 1 && c.stability >= 0.001),
		'Invalid FSRS memory state: non-zero difficulty/stability must be at least 1 / 0.001'
	);

export const reviewLogSchema = z.object({
	// Stored autoIncrement id is stripped on restore so IndexedDB assigns fresh keys;
	// keep z.number() (not .int()) so crafted 2^53+ ids remain restorable via reassignment.
	id: z.number().optional(),
	cardId: id(),
	ts: epochMsSchema,
	grade: z.number().int().min(1).max(4),
	state: z.number().int().min(0).max(3),
	stability: z.number().finite().min(0),
	difficulty: z.number().finite().min(0).max(10),
	elapsedDays: z.number().finite().min(0),
	scheduledDays: z.number().finite().min(0),
	reviewDurationMs: z.number().finite().min(0).optional()
});

export const streakSchema = z.object({
	id: z.literal('streak'),
	currentStreak: z.number().int().min(0),
	longestStreak: z.number().int().min(0),
	lastActiveDate: z.union([z.literal(''), dateKeySchema]),
	freezesAvailable: z.number().int().min(0),
	freezesUsed: z.number().int().min(0)
});

export const statsSchema = z.object({
	date: dateKeySchema,
	xp: z.number().finite().min(0),
	minutes: z.number().finite().min(0),
	lessonsCompleted: z.number().int().min(0),
	reviewsDone: z.number().int().min(0)
});

export const skillProfileSchema = z.object({
	skill,
	estimatedLevel: cefr,
	updatedAt: epochMsSchema
});

const examSkillScoresSchema = z.object({
	listening: z.number().finite().min(0).max(25),
	reading: z.number().finite().min(0).max(25),
	writing: z.number().finite().min(0).max(25),
	speaking: z.number().finite().min(0).max(25)
});

export const assessmentSchema = z.object({
	assessmentId: id(),
	kind: z.enum(['unit_checkpoint', 'cefr_milestone', 'delf_mock']),
	refId: id(),
	score: z.number().finite().min(0).max(100),
	xpAwarded: z.number().finite().min(0),
	completedAt: epochMsSchema,
	lastFailedAt: epochMsSchema.optional(),
	skillScores: examSkillScoresSchema.optional()
});

export const mistakeSchema = z.object({
	id: id(),
	source: z.enum(['lesson', 'checkpoint']),
	unitId: id(),
	exerciseId: id(),
	exerciseType: id(),
	cefrLevel: cefr,
	lastWrongAnswer: z.string().max(MAX_ANSWER_LENGTH),
	rubricRuleIds: z.array(id()).max(MAX_RUBRIC_RULES),
	missCount: z.number().int().min(1),
	lastMissedAt: epochMsSchema,
	resolvedAt: epochMsSchema.nullable()
});

export const practiceProgressSchema = z.object({
	id: id(),
	kind: z.enum(['verb_tense', 'dialogue']),
	refId: id(),
	cefrLevel: cefr,
	bestScore: z.number().finite().min(0).max(100),
	attempts: z.number().int().min(0),
	correctStreak: z.number().int().min(0),
	updatedAt: epochMsSchema,
	lastXpDate: dateKeySchema.optional()
});

// Key order here is the canonical order used to compute the checksum.
export const backupPayloadSchema = z.object({
	settings: settingsSchema.nullable(),
	progress: z
		.array(progressSchema)
		.max(MAX_ROWS.progress)
		.refine((rows) => uniqueBy(rows, (r) => r.lessonId), 'Duplicate lessonId in progress'),
	srsCards: z
		.array(srsCardSchema)
		.max(MAX_ROWS.srsCards)
		.refine((rows) => uniqueBy(rows, (r) => r.cardId), 'Duplicate cardId in srsCards'),
	reviewLog: z.array(reviewLogSchema).max(MAX_ROWS.reviewLog),
	streak: z.array(streakSchema).max(1),
	stats: z
		.array(statsSchema)
		.max(MAX_ROWS.stats)
		.refine((rows) => uniqueBy(rows, (r) => r.date), 'Duplicate date in stats'),
	skillProfile: z
		.array(skillProfileSchema)
		.max(MAX_ROWS.skillProfile)
		.refine((rows) => uniqueBy(rows, (r) => r.skill), 'Duplicate skill in skillProfile'),
	assessments: z
		.array(assessmentSchema)
		.max(MAX_ROWS.assessments)
		.refine(
			(rows) => uniqueBy(rows, (r) => r.assessmentId),
			'Duplicate assessmentId in assessments'
		)
		.default([]),
	mistakes: z
		.array(mistakeSchema)
		.max(MAX_ROWS.mistakes)
		.refine((rows) => uniqueBy(rows, (r) => r.id), 'Duplicate id in mistakes')
		.default([]),
	practiceProgress: z
		.array(practiceProgressSchema)
		.max(MAX_ROWS.practiceProgress)
		.refine((rows) => uniqueBy(rows, (r) => r.id), 'Duplicate id in practiceProgress')
		.default([])
});
export type BackupPayload = z.infer<typeof backupPayloadSchema>;

export const CURRENT_BACKUP_VERSION = 4;

export const backupFileSchema = z
	.object({
		schemaVersion: z.literal(CURRENT_BACKUP_VERSION),
		exportedAt: z.string(),
		checksum: z.string(),
		payload: backupPayloadSchema
	})
	.strict();
export type BackupFile = z.infer<typeof backupFileSchema>;
