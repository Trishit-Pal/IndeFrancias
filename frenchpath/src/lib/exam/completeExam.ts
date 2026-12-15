// Persists the outcome of a DELF/DALF mock exam in ONE atomic transaction:
// failed attempts never advance the daily streak or overwrite a prior pass;
// first passes award tier XP once; repeat passes upgrade personal-best scores
// and per-épreuve breakdowns without re-awarding XP.
import { DEFAULT_SETTINGS, SETTINGS_KEY, writeAtomically, type AssessmentRecord } from '../db';
import { addStatsInTx, clampedMinutes } from '../db/repositories/stats';
import { recordDailyActivityInTx } from '../gamification/activity';
import { DELF_XP_BY_TIER } from '../assessment/tiers';
import { todayKey } from '../utils/date';
import type { ExamResult } from './score';

const MAX_EXAM_MINUTES = 60;

export interface CompleteExamInput {
	assessmentId: string;
	assessmentSlug: string;
	result: ExamResult;
	durationMs?: number;
	now?: Date;
}

export interface CompleteExamOutcome {
	awarded: boolean;
	xp: number;
	improvedScore: boolean;
}

export async function completeMockExam(input: CompleteExamInput): Promise<CompleteExamOutcome> {
	const now = input.now ?? new Date();
	const day = todayKey(now);
	const minutes = clampedMinutes(input.durationMs, MAX_EXAM_MINUTES);

	return writeAtomically(['assessments', 'stats', 'streak', 'settings'], async (tx) => {
		const assessments = tx.objectStore('assessments');
		const stats = tx.objectStore('stats');
		const streak = tx.objectStore('streak');
		const existing = await assessments.get(input.assessmentId);
		const alreadyPassed = Boolean(existing && existing.xpAwarded > 0);

		if (!input.result.passed) {
			if (!alreadyPassed) {
				const failedRecord: AssessmentRecord = {
					assessmentId: input.assessmentId,
					kind: 'delf_mock',
					refId: input.assessmentSlug,
					score: input.result.total,
					xpAwarded: 0,
					completedAt: now.getTime(),
					lastFailedAt: now.getTime(),
					skillScores: { ...input.result.perSkill }
				};
				await assessments.put(failedRecord);
			}
			if (minutes > 0) await addStatsInTx(stats, day, { minutes });
			return { awarded: false, xp: 0, improvedScore: false };
		}

		if (alreadyPassed && existing) {
			const improvedScore = input.result.total > existing.score;
			if (improvedScore || !existing.skillScores) {
				await assessments.put({
					...existing,
					score: Math.max(existing.score, input.result.total),
					completedAt: improvedScore ? now.getTime() : existing.completedAt,
					skillScores:
						improvedScore || !existing.skillScores
							? { ...input.result.perSkill }
							: existing.skillScores
				});
			}
			if (minutes > 0) await addStatsInTx(stats, day, { minutes });
			await recordDailyActivityInTx(streak, day);
			return { awarded: false, xp: 0, improvedScore };
		}

		const storedSettings = await tx.objectStore('settings').get(SETTINGS_KEY);
		const tier = storedSettings?.difficultyTier ?? DEFAULT_SETTINGS.difficultyTier;
		const xp = DELF_XP_BY_TIER[tier];
		const passedRecord: AssessmentRecord = {
			assessmentId: input.assessmentId,
			kind: 'delf_mock',
			refId: input.assessmentSlug,
			score: input.result.total,
			xpAwarded: xp,
			completedAt: now.getTime(),
			skillScores: { ...input.result.perSkill }
		};
		await assessments.put(passedRecord);
		await addStatsInTx(stats, day, { xp, minutes });
		await recordDailyActivityInTx(streak, day);
		return { awarded: true, xp, improvedScore: true };
	});
}
