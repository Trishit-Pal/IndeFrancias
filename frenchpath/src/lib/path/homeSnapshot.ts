// Single-transaction readonly snapshot for Home (/), eliminating multi-transaction
// fan-outs and torn UI states across settings, progress, SRS, stats, streak, and assessments.
import {
	readAtomically,
	SETTINGS_KEY,
	STREAK_KEY,
	type DailyStats,
	type ProgressRecord,
	type Settings,
	type SkillProfileRecord,
	type StreakRecord
} from '../db';
import { normalizeSettings } from '../db/repositories/settings';
import { INITIAL_STREAK } from '../db/repositories/streak';
import type { DailyGoal } from '../gamification/activity';
import { formatNextDueDuration } from '../srs/queue';
import { todayKey } from '../utils/date';

export interface HomeSnapshot {
	settings: Settings;
	progress: ProgressRecord[];
	dueCount: number;
	nextDue: string | null;
	cardCount: number;
	streak: StreakRecord;
	goal: DailyGoal;
	passedIds: Set<string>;
	skillProfiles: SkillProfileRecord[];
	allStats: DailyStats[];
	totalXp: number;
}

export async function loadHomeSnapshot(now: Date = new Date()): Promise<HomeSnapshot> {
	const today = todayKey(now);

	return readAtomically(
		['settings', 'progress', 'srsCards', 'streak', 'stats', 'skillProfile', 'assessments'],
		async (tx) => {
			const srsStore = tx.objectStore('srsCards');
			const dueIndex = srsStore.index('due');

			const [
				rawSettings,
				progress,
				dueCount,
				nextCursor,
				cardCount,
				rawStreak,
				allStats,
				skillProfiles,
				assessments
			] = await Promise.all([
				tx.objectStore('settings').get(SETTINGS_KEY),
				tx.objectStore('progress').getAll(),
				dueIndex.count(IDBKeyRange.upperBound(now)),
				dueIndex.openCursor(IDBKeyRange.lowerBound(now, true)),
				srsStore.count(),
				tx.objectStore('streak').get(STREAK_KEY),
				tx.objectStore('stats').getAll(),
				tx.objectStore('skillProfile').getAll(),
				tx.objectStore('assessments').getAll()
			]);

			const settings = normalizeSettings(rawSettings);
			const streak = rawStreak ?? { ...INITIAL_STREAK };
			const todayStat = allStats.find((s) => s.date === today);
			const todayXp = todayStat?.xp ?? 0;
			const goal: DailyGoal = {
				xp: todayXp,
				goal: settings.dailyGoalXp,
				met: todayXp >= settings.dailyGoalXp
			};
			const passedIds = new Set(
				assessments.filter((a) => a.xpAwarded > 0).map((a) => a.assessmentId)
			);
			const totalXp = allStats.reduce((sum, day) => sum + (day.xp ?? 0), 0);
			const nextDueCard = nextCursor?.value;
			const nextDue = nextDueCard
				? formatNextDueDuration(nextDueCard.due.getTime() - now.getTime())
				: null;

			return {
				settings,
				progress,
				dueCount,
				nextDue,
				cardCount,
				streak,
				goal,
				passedIds,
				skillProfiles,
				allStats,
				totalXp
			};
		}
	);
}
