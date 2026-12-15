<script lang="ts">
	import { onMount } from 'svelte';
	import InfoBanner from '$lib/components/InfoBanner.svelte';
	import { resolve } from '$app/paths';
	import type {
		AssessmentRecord,
		ProgressRecord,
		ReviewLogRecord,
		Skill,
		SkillProfileRecord,
		SrsCard
	} from '$lib/db/schema';
	import type { ExamSkill } from '$lib/exam/types';
	import { listUnitSummaries } from '$lib/content/loader';
	import { computeUnitStates, pickCurrentUnitId } from '$lib/lesson/progression';
	import type { DailyGoal } from '$lib/gamification/activity';
	import {
		buildTodayPlan,
		focusMode,
		weakestSkill as pickWeakestSkill
	} from '$lib/gamification/todayPlan';
	import type { Caps } from '$lib/gamification/todayPlan';
	import { ttsAvailable } from '$lib/audio/tts';
	import { cocoProgress, formatExamSkill, formatSkillName } from '$lib/i18n/formatters';
	import TodayCard from '$lib/gamification/TodayCard.svelte';
	import WeeklyPostcard from '$lib/gamification/WeeklyPostcard.svelte';
	import PassportStamps from '$lib/gamification/PassportStamps.svelte';
	import XpWeekChart from '$lib/gamification/XpWeekChart.svelte';
	import ActivityHeatmap from '$lib/gamification/ActivityHeatmap.svelte';
	import ReviewForecastChart from '$lib/gamification/ReviewForecastChart.svelte';
	import MemoryHealthCard from '$lib/gamification/MemoryHealthCard.svelte';
	import CefrMasteryCard from '$lib/gamification/CefrMasteryCard.svelte';
	import { evaluatePassportStamps } from '$lib/gamification/stamps';
	import { buildWeeklyRecap, type WeeklyRecap } from '$lib/gamification/weeklyRecap';
	import { loadProgressSnapshot } from '$lib/gamification/progressSnapshot';
	import {
		buildCefrMastery,
		buildMemoryMaturity,
		buildRecallSummary,
		buildReviewForecast
	} from '$lib/gamification/learningAnalytics';
	import { resetFsrsWeights as resetFsrsWeightsCommand } from '$lib/srs/optimizer';
	import { loadCaps } from '$lib/srs/caps';
	import { daysUntilDate, lastNDayKeys, todayKey } from '$lib/utils/date';
	import { effectiveStreak } from '$lib/gamification/streak';
	import { shareProgress } from '$lib/share/shareCard';
	import { shellChrome } from '$lib/shell/chrome.svelte';
	import CharacterCoco from '$lib/components/CharacterCoco.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import * as m from '$lib/paraglide/messages';

	const EXAM_SKILLS: readonly ExamSkill[] = ['listening', 'reading', 'writing', 'speaking'];

	let loadError = $state(false);
	let streak = $state(0);
	let longestStreak = $state(0);
	let todayXp = $state(0);
	let completed = $state(0);
	let progressRecords = $state<ProgressRecord[]>([]);
	let srsCards = $state<SrsCard[]>([]);
	let recentLogs30d = $state<ReviewLogRecord[]>([]);
	let targetRetention = $state(0.9);
	let due = $state(0);
	const unitSummaries = listUnitSummaries();
	let weekXp = $state<{ date: string; label: string; xp: number }[]>([]);
	let skillProfiles = $state<SkillProfileRecord[]>([]);
	let assessments = $state<AssessmentRecord[]>([]);
	let targetExamDate = $state<string | null>(null);
	let fsrsWeights = $state<number[] | null>(null);
	let fsrsOptimizedReviewCount = $state(0);
	let resettingFsrs = $state(false);
	let reduceMotion = $state(false);
	let weekReviewed = $state(0);
	let totalXp = $state(0);
	let heatmap = $state<{ date: string; xp: number; minutes: number }[]>([]);

	function skillLabel(skill: Skill): string {
		if (skill === 'listening') return m.weak_skill_listening();
		if (skill === 'reading') return m.weak_skill_reading();
		if (skill === 'spokenInteraction') return m.weak_skill_speaking_interaction();
		if (skill === 'spokenProduction') return m.weak_skill_speaking_production();
		return m.weak_skill_writing();
	}

	const SKILL_COLORS: Record<Skill, string> = {
		listening: 'var(--fp-seine)',
		reading: 'var(--fp-sage)',
		spokenInteraction: 'var(--fp-jaipur)',
		spokenProduction: 'var(--fp-terracotta)',
		writing: 'var(--fp-ochre)'
	};

	const totalCards = $derived(srsCards.length);
	const coco = $derived(cocoProgress(totalXp));
	const cocoLevel = $derived(coco.level);
	const cocoXpPercent = $derived(coco.percent);
	const xpToNextLevel = $derived(cocoLevel >= 10 ? 0 : 250 - (totalXp % 250));

	const reviewForecast = $derived(buildReviewForecast(srsCards));
	const memoryMaturity = $derived(buildMemoryMaturity(srsCards));
	const recallSummary = $derived(buildRecallSummary(recentLogs30d, targetRetention));
	const cefrMastery = $derived(buildCefrMastery(unitSummaries, progressRecords, assessments));

	const passportStamps = $derived(
		evaluatePassportStamps({
			units: unitSummaries,
			progress: progressRecords,
			assessments,
			longestStreak,
			vocabCount: totalCards,
			cocoLevel
		})
	);

	const weakestSkillName = $derived(pickWeakestSkill(skillProfiles));
	const weakestSkill = $derived(skillProfiles.find((p) => p.skill === weakestSkillName));

	// null = still loading. Caps can take up to 3 s (voicesReady), so the plan
	// renders first with the uncapped focus mode and is rebuilt when caps arrive.
	let caps = $state<Caps | null>(null);
	let todayInputs = $state<{ goal: DailyGoal; nextUnitId: string | null } | null>(null);
	const todayPlan = $derived(
		todayInputs
			? buildTodayPlan({
					dueCount: due,
					focusSkill: weakestSkillName,
					caps: caps ?? { tts: true, asr: true },
					goal: todayInputs.goal,
					hasLessonsLeft: todayInputs.nextUnitId !== null
				})
			: null
	);

	let recap = $state<WeeklyRecap | null>(null);

	const examCountdown = $derived(daysUntilDate(targetExamDate));

	const weakestReviewMode = $derived.by(
		() => focusMode(weakestSkill?.skill ?? null, caps ?? { tts: ttsAvailable(), asr: false }).mode
	);

	onMount(async () => {
		try {
			const snap = await loadProgressSnapshot(unitSummaries);

			targetExamDate = snap.settings.targetExamDate;
			targetRetention = snap.settings.targetRetention;
			fsrsWeights = snap.settings.fsrsWeights;
			fsrsOptimizedReviewCount = snap.settings.fsrsOptimizedReviewCount;
			reduceMotion = snap.settings.reduceMotion;

			streak = effectiveStreak(snap.streak, todayKey());
			longestStreak = snap.streak.longestStreak;
			todayXp = snap.todayStat.xp;
			progressRecords = snap.progress;
			completed = snap.completedUnits;
			srsCards = snap.srsCards;
			recentLogs30d = snap.recentLogs30d;
			due = snap.dueCount;
			shellChrome.dueCount = snap.dueCount;
			assessments = snap.assessments;
			totalXp = snap.totalXp;
			skillProfiles = snap.skillProfiles;

			const statsByDate = new Map(snap.allStats.map((s) => [s.date, s] as const));
			const keys = lastNDayKeys(7);
			weekXp = keys.map((date) => ({
				date,
				label: date.slice(5),
				xp: statsByDate.get(date)?.xp ?? 0
			}));
			weekReviewed = keys.reduce((sum, date) => sum + (statsByDate.get(date)?.reviewsDone ?? 0), 0);
			heatmap = lastNDayKeys(84).map((date) => ({
				date,
				xp: statsByDate.get(date)?.xp ?? 0,
				minutes: statsByDate.get(date)?.minutes ?? 0
			}));

			const states = computeUnitStates(
				unitSummaries,
				Object.fromEntries(snap.progress.map((p) => [p.lessonId, p])),
				snap.passedIds,
				snap.settings.placedLevel
			);
			todayInputs = {
				goal: snap.goal,
				nextUnitId: pickCurrentUnitId(unitSummaries, states, snap.settings.placedLevel)
			};

			const weekKeySet = new Set(keys);
			recap = buildWeeklyRecap({
				logs: snap.weekLogs,
				stats: snap.allStats.filter((s) => weekKeySet.has(s.date)),
				streak,
				unitsDone: snap.completedUnits,
				unitsTotal: unitSummaries.length
			});

			void loadCaps().then((c) => (caps = c));
		} catch {
			// IndexedDB unavailable or a read failed: say so instead of showing a blank, zeroed page.
			loadError = true;
		}
	});

	function assessmentLabel(a: AssessmentRecord): string {
		if (a.kind === 'delf_mock') {
			if (a.refId === 'delf-b1' || a.refId === 'b1' || a.assessmentId === 'delf_mock:b1') {
				return m.exam_mock_label({ exam: 'DELF', level: 'B1' });
			}
			if (a.refId === 'delf-b2' || a.refId === 'b2' || a.assessmentId === 'delf_mock:b2') {
				return m.exam_mock_label({ exam: 'DELF', level: 'B2' });
			}
			if (a.refId === 'dalf-c1' || a.refId === 'c1' || a.assessmentId === 'dalf_mock:c1') {
				return m.exam_mock_label({ exam: 'DALF', level: 'C1' });
			}
			return m.exam_mock_label({ exam: 'DELF', level: 'A2' });
		}
		if (a.kind === 'cefr_milestone') return m.progress_assessment_milestone({ id: a.refId });
		return m.progress_assessment_checkpoint({ id: a.refId });
	}

	async function resetFsrsWeights(): Promise<void> {
		if (resettingFsrs) return;
		resettingFsrs = true;
		try {
			await resetFsrsWeightsCommand();
			fsrsWeights = null;
			fsrsOptimizedReviewCount = 0;
		} catch {
			loadError = true;
		} finally {
			resettingFsrs = false;
		}
	}
</script>

<svelte:head><title>{m.progress_title()} · FrenchPath</title></svelte:head>

<main class="page-shell">
	<header class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
		<div>
			<p class="fp-eyebrow text-primary" lang="fr">L'Atelier</p>
			<h1 class="fp-display-lg text-balance text-foreground">{m.progress_title()}</h1>
			<p class="mt-0.5 text-sm text-muted">{m.progress_subtitle()}</p>
			{#if examCountdown !== null}
				<p class="mt-1.5 text-sm font-medium text-primary" data-testid="exam-countdown">
					{examCountdown === 1
						? m.progress_exam_one_day()
						: m.progress_exam_many_days({ days: examCountdown })}
				</p>
			{/if}
		</div>
		<button
			type="button"
			class="btn-secondary shrink-0 self-start text-sm sm:self-auto"
			data-testid="share-progress"
			onclick={() =>
				void shareProgress({
					title: m.share_progress_title(),
					subtitle: m.share_progress_summary({
						lessons: String(completed),
						streak: String(streak)
					}),
					streak,
					xp: todayXp
				})}
		>
			<Icon name="share" size={16} class="mr-2" />
			{m.share_progress()}
		</button>
	</header>

	<div class="fp-jump-pills mt-4" role="group" aria-label={m.progress_title()}>
		<a class="fp-jump-pill" href="#overview">{m.progress_tab_overview()}</a>
		<a class="fp-jump-pill" href="#skills">{m.progress_tab_skills()}</a>
		<a class="fp-jump-pill" href="#activity">{m.progress_tab_activity()}</a>
		<a class="fp-jump-pill" href="#passport">{m.progress_tab_passport()}</a>
	</div>

	{#if loadError}
		<InfoBanner variant="error" role="alert" class="mt-4">
			<p>{m.home_load_error()}</p>
			<button type="button" class="btn-secondary mt-3 text-sm" onclick={() => location.reload()}>
				{m.common_retry()}
			</button>
		</InfoBanner>
	{/if}

	<section id="overview" class="fp-anchor-section mt-5 space-y-4">
		{#if (todayPlan && todayInputs) || recap}
			<div class="grid gap-4 lg:grid-cols-2">
				{#if todayPlan && todayInputs}
					<TodayCard plan={todayPlan} nextUnitId={todayInputs.nextUnitId} />
				{/if}
				{#if recap}
					<WeeklyPostcard {recap} />
				{/if}
			</div>
		{/if}

		<!-- Unified KPI strip: 2+2+1 on phones, balanced 3+2 on tablets, 5-up on desktop -->
		<ul class="grid grid-cols-2 gap-3 md:grid-cols-6 lg:grid-cols-5">
			<li class="fp-stat-card md:col-span-2 lg:col-span-1">
				<span class="fp-stat-icon" style="color: var(--fp-saffron-text)">
					<Icon name="flame" size={20} />
				</span>
				<span class="fp-stat-num fp-serif">{streak}</span>
				<span class="fp-stat-lbl">{m.stat_streak()}</span>
				<span
					class="fp-figure mt-0.5 flex flex-wrap items-baseline gap-x-1 text-[11px] text-muted"
					data-testid="longest-streak"
				>
					<span>{m.progress_longest_streak()}:</span>
					<strong class="font-semibold whitespace-nowrap text-foreground">{longestStreak}</strong>
				</span>
			</li>

			<li class="fp-stat-card md:col-span-2 lg:col-span-1">
				<span class="fp-stat-icon" style="color: var(--fp-saffron-text)">
					<Icon name="spark" size={20} />
				</span>
				<span class="fp-stat-num fp-serif">{todayXp}</span>
				<span class="fp-stat-lbl">{m.stat_xp()}</span>
			</li>

			<li class="fp-stat-card md:col-span-2 lg:col-span-1">
				<span class="fp-stat-icon" style="color: var(--fp-sage-text)">
					<Icon name="check" size={20} />
				</span>
				<span class="fp-stat-num fp-serif">{completed}</span>
				<span class="fp-stat-lbl">{m.stat_lessons()}</span>
			</li>

			<li class="fp-stat-card md:col-span-3 lg:col-span-1">
				<span class="fp-stat-icon" style="color: var(--fp-seine-text)">
					<Icon name="cards" size={20} />
				</span>
				<span class="fp-stat-num fp-serif">{totalCards}</span>
				<span class="fp-stat-lbl">{m.stat_cards()}</span>
				<a
					class="mt-1 inline-flex min-h-11 items-center text-xs font-semibold text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]"
					href={resolve('/lexicon')}
					data-testid="progress-lexicon-link"
				>
					{m.lexicon_short_link()} →
				</a>
			</li>

			<li class="fp-stat-card col-span-2 md:col-span-3 lg:col-span-1">
				<span class="fp-stat-icon" style="color: var(--fp-jaipur-text)">
					<Icon name="review" size={20} />
				</span>
				<span class="fp-stat-num fp-serif" data-testid="review-forecast">{due}</span>
				<span class="fp-stat-lbl">{m.stat_due()}</span>
				{#if due > 0}
					<a
						class="mt-1 inline-flex min-h-11 items-center text-xs font-semibold text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]"
						href={resolve('/review')}
					>
						{m.nav_review()} →
					</a>
				{/if}
			</li>
		</ul>

		<div class="grid gap-4 lg:grid-cols-3">
			<XpWeekChart days={weekXp} {weekReviewed} />

			<div class="surface-card flex flex-col items-center justify-center p-4 text-center">
				<CharacterCoco size="lg" level={cocoLevel} animate={!reduceMotion} />
				<p class="fp-serif mt-2 text-lg text-foreground">
					{m.home_coco_level({ level: String(cocoLevel) })}
				</p>
				<div class="fp-progress-bar mt-2 w-full">
					<div
						class="fp-progress-fill"
						role="progressbar"
						aria-label={m.home_coco_level({ level: String(cocoLevel) })}
						aria-valuenow={Math.round(cocoXpPercent)}
						aria-valuemin={0}
						aria-valuemax={100}
						style="width: {cocoXpPercent}%"
					></div>
				</div>
				<p class="fp-figure mt-1.5 text-xs text-muted">
					{#if cocoLevel < 10}{m.progress_xp_to_next({
							xp: String(xpToNextLevel),
							level: String(cocoLevel + 1)
						})}{:else}{m.progress_level_max()}{/if}
				</p>
			</div>
		</div>

		<div class="grid gap-4 lg:grid-cols-2">
			<ReviewForecastChart days={reviewForecast} />
			<CefrMasteryCard bands={cefrMastery} />
		</div>
	</section>

	<section id="skills" class="fp-anchor-section mt-5 grid gap-4 lg:grid-cols-3">
		<div class="space-y-4 lg:col-span-2">
			<MemoryHealthCard maturity={memoryMaturity} recall={recallSummary} />

			{#if skillProfiles.length > 0}
				<div class="surface-card p-4" data-testid="skill-profile">
					<h2 class="fp-serif text-lg text-balance text-foreground">{m.progress_skills()}</h2>
					{#if weakestSkill}
						<p class="mt-1 text-xs text-muted" data-testid="weak-skill">
							{m.progress_focus_area()}: {formatSkillName(weakestSkill.skill)} ({weakestSkill.estimatedLevel})
							<a
								class="ml-1 inline-flex min-h-11 items-center text-primary underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]"
								href="{resolve('/review')}?mode={weakestReviewMode}"
							>
								{m.nav_review()} →
							</a>
						</p>
					{/if}
					<ul class="mt-3 space-y-3">
						{#each skillProfiles as profile (profile.skill)}
							{@const pct =
								(['A1', 'A2', 'B1', 'B2', 'C1'].indexOf(profile.estimatedLevel) + 1) * 20}
							<li>
								<div class="flex justify-between text-sm">
									<span class="text-foreground">{skillLabel(profile.skill)}</span>
									<span class="fp-figure font-medium text-primary">{profile.estimatedLevel}</span>
								</div>
								<div
									class="mt-1 h-2.5 overflow-hidden rounded-full"
									style="border: 1px solid var(--fp-border); background: var(--fp-paper-warm)"
								>
									<div
										class="fp-progress-fill h-full rounded-full"
										role="progressbar"
										aria-label={skillLabel(profile.skill)}
										aria-valuetext={profile.estimatedLevel}
										aria-valuenow={pct}
										aria-valuemin={0}
										aria-valuemax={100}
										style="width: {pct}%; background: {SKILL_COLORS[profile.skill]}"
									></div>
								</div>
							</li>
						{/each}
					</ul>
				</div>
			{/if}
		</div>

		<div class="space-y-4 lg:col-span-1">
			<div class="surface-card p-4" data-testid="fsrs-status" aria-live="polite">
				<h2 class="fp-serif text-lg text-balance text-foreground">
					{m.fsrs_personalized_title()}
				</h2>
				{#if fsrsWeights}
					<p class="mt-1 text-xs text-muted">
						{m.fsrs_personalized_on({ count: fsrsOptimizedReviewCount })}
					</p>
					<button
						type="button"
						class="btn-secondary mt-3 text-sm"
						data-testid="fsrs-reset"
						disabled={resettingFsrs}
						onclick={() => void resetFsrsWeights()}
					>
						{m.fsrs_reset_defaults()}
					</button>
				{:else}
					<p class="mt-1 text-xs text-muted">{m.fsrs_personalized_off()}</p>
				{/if}
			</div>

			{#if assessments.length > 0}
				<div class="surface-card p-4" data-testid="assessment-history">
					<h2 class="fp-serif text-lg text-balance text-foreground">
						{m.progress_assessment_history()}
					</h2>
					<ul class="mt-3 divide-y divide-border text-sm">
						{#each assessments as a (a.assessmentId)}
							<li class="py-2.5">
								<div class="flex justify-between gap-2">
									<span class="text-foreground">{assessmentLabel(a)}</span>
									<span class="fp-figure shrink-0 text-muted">
										{a.kind === 'delf_mock' ? `${a.score}/100` : `${a.score}%`}{#if a.xpAwarded > 0}
											· +{a.xpAwarded} XP
										{/if}
									</span>
								</div>
								{#if a.skillScores}
									<ul
										class="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs"
										data-testid="exam-skill-breakdown"
									>
										{#each EXAM_SKILLS as sk (sk)}
											{@const s = a.skillScores[sk]}
											<li>
												<div class="flex justify-between gap-1">
													<span class="truncate text-muted">{formatExamSkill(sk)}</span>
													<span
														class="fp-figure font-medium"
														style="color: {s < 5 ? 'var(--fp-error-text)' : 'var(--fp-ink)'}"
													>
														{s}/25
													</span>
												</div>
												<div
													class="mt-0.5 h-1.5 overflow-hidden rounded-full"
													style="background: var(--fp-paper-warm)"
												>
													<div
														class="h-full rounded-full"
														style="width: {(s / 25) * 100}%; background: {s < 5
															? 'var(--fp-error)'
															: 'var(--fp-primary)'}"
													></div>
												</div>
											</li>
										{/each}
									</ul>
								{/if}
							</li>
						{/each}
					</ul>
				</div>
			{/if}
		</div>
	</section>

	<section id="activity" class="fp-anchor-section mt-5">
		<ActivityHeatmap cells={heatmap} />
	</section>

	<section id="passport" class="fp-anchor-section mt-5">
		<PassportStamps stamps={passportStamps} />
	</section>
</main>

<style>
	/* Tinted glyph badge atop each stat card. */
	.fp-stat-icon {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 34px;
		border-radius: 10px;
		background: var(--fp-paper-warm);
	}
</style>
