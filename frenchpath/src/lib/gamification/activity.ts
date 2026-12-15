// Ties learning activity to the retention loop: updates the daily streak and
// reports daily-goal progress. Called from lesson completion and reviews.
import { statsRepo, settingsRepo, writeAtomically, STREAK_KEY, type WritableStore } from '../db';
import { INITIAL_STREAK } from '../db/repositories/streak';
import { updateStreak } from './streak';
import { todayKey } from '../utils/date';

/** Records that the learner was active today, advancing the streak once per day. */
export async function recordDailyActivity(now: Date = new Date()): Promise<void> {
	const day = todayKey(now);
	await writeAtomically(['streak'], (tx) => recordDailyActivityInTx(tx.objectStore('streak'), day));
}

/** {@link recordDailyActivity} inside a caller's transaction; `day` is a {@link todayKey}. */
export async function recordDailyActivityInTx(
	store: WritableStore<'streak'>,
	day: string
): Promise<void> {
	const streak = (await store.get(STREAK_KEY)) ?? { ...INITIAL_STREAK };
	const updated = updateStreak(streak, day);
	if (updated !== streak) await store.put(updated);
}

export interface DailyGoal {
	xp: number;
	goal: number;
	met: boolean;
}

/** Today's XP against the configured daily goal. */
export async function dailyGoalProgress(now: Date = new Date()): Promise<DailyGoal> {
	const [stats, settings] = await Promise.all([
		statsRepo.getStats(todayKey(now)),
		settingsRepo.getSettings()
	]);
	return { xp: stats.xp, goal: settings.dailyGoalXp, met: stats.xp >= settings.dailyGoalXp };
}
