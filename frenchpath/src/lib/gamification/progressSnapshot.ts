// Single-transaction readonly snapshot for /progress (L'Atelier).
// Reads all required stores in ONE point-in-time IndexedDB transaction, keeping
// reviewLog bounded to the trailing 30 days via its `ts` index.
import type { UnitSummary } from '../content/schema';
import {
	readAtomically,
	SETTINGS_KEY,
	STREAK_KEY,
	type AssessmentRecord,
	type DailyStats,
	type ProgressRecord,
	type ReviewLogRecord,
	type Settings,
	type SkillProfileRecord,
	type SrsCard,
	type StreakRecord
} from '../db';
import { normalizeSettings } from '../db/repositories/settings';
import { INITIAL_STREAK } from '../db/repositories/streak';
import type { DailyGoal } from './activity';
import { weekStartMs } from './weeklyRecap';
import { lastNDayKeys, todayKey } from '../utils/date';

const THIRTY_DAYS_MS = 30 * 86_400_000;

export interface ProgressSnapshot {
	settings: Settings;
	streak: StreakRecord;
	progress: ProgressRecord[];
	completedUnits: number;
	srsCards: SrsCard[];
	dueCount: number;
	recentLogs30d: ReviewLogRecord[];
	weekLogs: ReviewLogRecord[];
	assessments: AssessmentRecord[];
	passedIds: Set<string>;
	allStats: DailyStats[];
	todayStat: DailyStats;
	goal: DailyGoal;
	totalXp: number;
	skillProfiles: SkillProfileRecord[];
}

export async function loadProgressSnapshot(
	unitSummaries: readonly UnitSummary[],
	now: Date = new Date()
): Promise<ProgressSnapshot> {
	const today = todayKey(now);
	const weekStart = weekStartMs(now);
	const thirtyDaysStart = new Date(`${lastNDayKeys(30, now)[0]}T00:00:00`).getTime();
	const sinceMs = Math.min(weekStart, thirtyDaysStart, now.getTime() - THIRTY_DAYS_MS);
	const activeUnitIds = new Set(unitSummaries.map((u) => u.id));

	return readAtomically(
		[
			'settings',
			'progress',
			'srsCards',
			'reviewLog',
			'streak',
			'stats',
			'skillProfile',
			'assessments'
		],
		async (tx) => {
			const [
				rawSettings,
				progress,
				srsCards,
				recentLogs30d,
				rawStreak,
				allStats,
				skillProfiles,
				rawAssessments
			] = await Promise.all([
				tx.objectStore('settings').get(SETTINGS_KEY),
				tx.objectStore('progress').getAll(),
				tx.objectStore('srsCards').getAll(),
				tx.objectStore('reviewLog').index('ts').getAll(IDBKeyRange.lowerBound(sinceMs)),
				tx.objectStore('streak').get(STREAK_KEY),
				tx.objectStore('stats').getAll(),
				tx.objectStore('skillProfile').getAll(),
				tx.objectStore('assessments').getAll()
			]);

			const settings = normalizeSettings(rawSettings);
			const streak = rawStreak ?? { ...INITIAL_STREAK };
			const nowMs = now.getTime();
			const dueCount = srsCards.filter((c) => c.due.getTime() <= nowMs).length;
			const completedUnits = progress.filter(
				(p) => p.status === 'completed' && activeUnitIds.has(p.lessonId)
			).length;
			const assessments = [...rawAssessments].sort((a, b) => b.completedAt - a.completedAt);
			const passedIds = new Set(
				rawAssessments.filter((a) => a.xpAwarded > 0).map((a) => a.assessmentId)
			);
			const todayStat: DailyStats = allStats.find((s) => s.date === today) ?? {
				date: today,
				xp: 0,
				minutes: 0,
				lessonsCompleted: 0,
				reviewsDone: 0
			};
			const goal: DailyGoal = {
				xp: todayStat.xp,
				goal: settings.dailyGoalXp,
				met: todayStat.xp >= settings.dailyGoalXp
			};
			const totalXp = allStats.reduce((sum, s) => sum + (s.xp ?? 0), 0);
			const weekLogs = recentLogs30d.filter((l) => l.ts >= weekStart);

			return {
				settings,
				streak,
				progress,
				completedUnits,
				srsCards,
				dueCount,
				recentLogs30d,
				weekLogs,
				assessments,
				passedIds,
				allStats,
				todayStat,
				goal,
				totalXp,
				skillProfiles
			};
		}
	);
}
