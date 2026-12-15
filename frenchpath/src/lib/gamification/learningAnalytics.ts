// Pure on-device learning analytics builders for /progress (L'Atelier).
// Operates strictly on IndexedDB snapshots; zero DOM or network coupling.
import type { UnitSummary } from '../content/schema';
import type {
	AssessmentRecord,
	CefrLevel,
	ProgressRecord,
	ReviewLogRecord,
	SrsCard
} from '../db/schema';
import { isLeech } from '../srs/leech';
import { nextNDayKeys, todayKey } from '../utils/date';

const CEFR_LEVELS: readonly CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1'];
const MILESTONE_REF_BY_LEVEL: Record<CefrLevel, string> = {
	A1: 'mA1',
	A2: 'mA2',
	B1: 'mB1',
	B2: 'mB2',
	C1: 'mC1'
};

/** FSRS stability threshold (days) distinguishing Mature cards from Young cards. */
export const MATURE_STABILITY_DAYS = 21;
/** Upper cap (ms) on single-card response duration when computing median answer pace. */
const MAX_PACE_MS = 120_000;

export interface ForecastDay {
	date: string;
	label: string;
	count: number;
	isToday: boolean;
}

/**
 * Buckets scheduled SRS cards across the next `days` local calendar days.
 * Cards overdue before today are grouped into Today (index 0) because they are due now.
 */
export function buildReviewForecast(
	cards: readonly SrsCard[],
	now: Date = new Date(),
	days = 7
): ForecastDay[] {
	const keys = nextNDayKeys(days, now);
	const today = keys[0] ?? todayKey(now);
	const indexByDay = new Map(keys.map((k, i) => [k, i] as const));
	const counts = new Array<number>(keys.length).fill(0);

	for (const card of cards) {
		const dueDate = card.due instanceof Date ? card.due : new Date(card.due);
		if (Number.isNaN(dueDate.getTime())) continue;
		const key = todayKey(dueDate);
		if (key <= today) {
			counts[0] = (counts[0] ?? 0) + 1;
		} else {
			const idx = indexByDay.get(key);
			if (idx !== undefined) counts[idx] = (counts[idx] ?? 0) + 1;
		}
	}

	return keys.map((date, i) => ({
		date,
		label: date.slice(5),
		count: counts[i] ?? 0,
		isToday: i === 0
	}));
}

export type MemoryStage = 'new' | 'learning' | 'young' | 'mature';

/** Classifies a single SRS card into its FSRS memory maturity stage. */
export function classifyMemoryStage(card: SrsCard): MemoryStage {
	if (card.state === 0 || card.reps === 0) return 'new';
	if (card.state === 1 || card.state === 3) return 'learning';
	if (card.stability >= MATURE_STABILITY_DAYS) return 'mature';
	return 'young';
}

export interface MemoryMaturity {
	total: number;
	newCount: number;
	learningCount: number;
	youngCount: number;
	matureCount: number;
	leechCount: number;
}

/** Classifies SRS cards into FSRS memory stages (New / Learning / Young / Mature) + leech count. */
export function buildMemoryMaturity(cards: readonly SrsCard[]): MemoryMaturity {
	let newCount = 0;
	let learningCount = 0;
	let youngCount = 0;
	let matureCount = 0;
	let leechCount = 0;

	for (const card of cards) {
		if (isLeech(card)) leechCount += 1;
		const stage = classifyMemoryStage(card);
		if (stage === 'new') newCount += 1;
		else if (stage === 'learning') learningCount += 1;
		else if (stage === 'mature') matureCount += 1;
		else youngCount += 1;
	}

	return {
		total: cards.length,
		newCount,
		learningCount,
		youngCount,
		matureCount,
		leechCount
	};
}

export interface RecallSummary {
	totalReviews: number;
	/** 0–100 actual recall share (grades Hard/Good/Easy over total reviews), null when 0 reviews. */
	recallRate: number | null;
	/** Configured FSRS target retention percentage (e.g. 90). */
	targetPercent: number;
	/** Median response time in seconds (1 decimal) across timed reviews, null when none recorded. */
	medianSeconds: number | null;
}

export function buildRecallSummary(
	logs: readonly ReviewLogRecord[],
	targetRetention: number
): RecallSummary {
	const targetPercent = Math.round(Math.min(0.99, Math.max(0.7, targetRetention)) * 100);
	if (logs.length === 0) {
		return { totalReviews: 0, recallRate: null, targetPercent, medianSeconds: null };
	}

	let recalled = 0;
	const durationsMs: number[] = [];
	for (const log of logs) {
		if (log.grade > 1) recalled += 1;
		if (
			typeof log.reviewDurationMs === 'number' &&
			Number.isFinite(log.reviewDurationMs) &&
			log.reviewDurationMs > 0
		) {
			durationsMs.push(Math.min(log.reviewDurationMs, MAX_PACE_MS));
		}
	}

	let medianSeconds: number | null = null;
	if (durationsMs.length > 0) {
		durationsMs.sort((a, b) => a - b);
		const mid = Math.floor(durationsMs.length / 2);
		const medianMs =
			durationsMs.length % 2 === 1
				? durationsMs[mid]!
				: (durationsMs[mid - 1]! + durationsMs[mid]!) / 2;
		medianSeconds = Math.round((medianMs / 1000) * 10) / 10;
	}

	return {
		totalReviews: logs.length,
		recallRate: Math.round((recalled / logs.length) * 100),
		targetPercent,
		medianSeconds
	};
}

export interface CefrBandMastery {
	level: CefrLevel;
	completed: number;
	total: number;
	pct: number;
	milestonePassed: boolean;
}

export function buildCefrMastery(
	units: readonly UnitSummary[],
	progress: readonly ProgressRecord[],
	assessments: readonly AssessmentRecord[]
): CefrBandMastery[] {
	const completedIds = new Set(
		progress.filter((p) => p.status === 'completed').map((p) => p.lessonId)
	);
	const passedRefs = new Set(assessments.filter((a) => a.xpAwarded > 0).map((a) => a.refId));

	return CEFR_LEVELS.map((level) => {
		const bandUnits = units.filter((u) => u.cefrLevel === level);
		const completed = bandUnits.filter((u) => completedIds.has(u.id)).length;
		const total = bandUnits.length;
		return {
			level,
			completed,
			total,
			pct: total === 0 ? 0 : Math.round((completed / total) * 100),
			milestonePassed: passedRefs.has(MILESTONE_REF_BY_LEVEL[level])
		};
	}).filter((band) => band.total > 0);
}
