<script lang="ts">
	import { onMount } from 'svelte';
	import InfoBanner from '$lib/components/InfoBanner.svelte';
	import { resolve } from '$app/paths';
	import {
		progressRepo,
		statsRepo,
		streakRepo,
		srsRepo,
		skillProfileRepo,
		assessmentsRepo,
		settingsRepo
	} from '$lib/db';
	import type {
		AssessmentRecord,
		DailyStats,
		ProgressRecord,
		Skill,
		SkillProfileRecord
	} from '$lib/db/schema';
	import { countDue } from '$lib/srs/queue';
	import { listUnitSummaries } from '$lib/content/loader';
	import { passedAssessmentIds } from '$lib/assessment/checkpoint';
	import { computeUnitStates } from '$lib/lesson/progression';
	import { dailyGoalProgress, type DailyGoal } from '$lib/gamification/activity';
	import {
		buildTodayPlan,
		focusMode,
		weakestSkill as pickWeakestSkill
	} from '$lib/gamification/todayPlan';
	import type { Caps } from '$lib/gamification/todayPlan';
	import { ttsAvailable } from '$lib/audio/tts';
	import { cocoProgress, formatSkillName } from '$lib/i18n/formatters';
	import TodayCard from '$lib/gamification/TodayCard.svelte';
	import WeeklyPostcard from '$lib/gamification/WeeklyPostcard.svelte';
	import PassportStamps from '$lib/gamification/PassportStamps.svelte';
	import { evaluatePassportStamps } from '$lib/gamification/stamps';
	import { buildWeeklyRecap, weekStartMs, type WeeklyRecap } from '$lib/gamification/weeklyRecap';
	import { getLogsSince } from '$lib/db/repositories/reviewLog';
	import { loadCaps } from '$lib/srs/caps';
	import { todayKey, lastNDayKeys } from '$lib/utils/date';
	import { effectiveStreak } from '$lib/gamification/streak';
	import { shareProgress } from '$lib/share/shareCard';
	import { shellChrome } from '$lib/shell/chrome.svelte';
	import CharacterCoco from '$lib/components/CharacterCoco.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import * as m from '$lib/paraglide/messages';

	let loadError = $state(false);
	let streak = $state(0);
	let longestStreak = $state(0);
	let todayXp = $state(0);
	let completed = $state(0);
	let progressRecords = $state<ProgressRecord[]>([]);
	let totalCards = $state(0);
	let due = $state(0);
	const unitSummaries = listUnitSummaries();
	let weekXp = $state<{ date: string; label: string; xp: number }[]>([]);
	let selectedXpIndex = $state<number | null>(null);
	let skillProfiles = $state<SkillProfileRecord[]>([]);
	let assessments = $state<AssessmentRecord[]>([]);
	let targetExamDate = $state<string | null>(null);
	let fsrsWeights = $state<number[] | null>(null);
	let fsrsOptimizedReviewCount = $state(0);
	let resettingFsrs = $state(false);
	let reduceMotion = $state(false);
	let weekReviewed = $state(0);
	let totalXp = $state(0);
	let heatmap = $state<{ date: string; xp: number }[]>([]);
	let selectedHeatIndex = $state<number | null>(null);
	let focusedHeatIndex = $state(83);
	let heatmapGridEl = $state<HTMLElement | null>(null);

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

	// 12-week practice heatmap: a sage-growth ramp built from tokens with
	// color-mix, so level 0 stays a faint neutral and 1–3 deepen toward sage —
	// both themes adapt automatically (--fp-paper flips per theme).
	const HEAT_COLORS = [
		'color-mix(in srgb, var(--fp-ink) 7%, var(--fp-paper))',
		'color-mix(in srgb, var(--fp-sage) 30%, var(--fp-paper))',
		'color-mix(in srgb, var(--fp-sage) 58%, var(--fp-paper))',
		'var(--fp-sage)'
	];
	function heatLevel(xp: number): number {
		if (xp <= 0) return 0;
		if (xp < 20) return 1;
		if (xp < 50) return 2;
		return 3;
	}

	// Coco companion grows with cumulative XP (laurel crown at Level 5, caps at 100% on Level 10).
	const coco = $derived(cocoProgress(totalXp));
	const cocoLevel = $derived(coco.level);
	const cocoXpPercent = $derived(coco.percent);
	const xpToNextLevel = $derived(cocoLevel >= 10 ? 0 : 250 - (totalXp % 250));
	const heatmapTotalXp = $derived(heatmap.reduce((sum, cell) => sum + cell.xp, 0));
	const selectedHeatCell = $derived(
		selectedHeatIndex !== null ? (heatmap[selectedHeatIndex] ?? null) : null
	);
	const selectedXpDay = $derived(
		selectedXpIndex !== null ? (weekXp[selectedXpIndex] ?? null) : null
	);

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

	async function loadRecap(
		allStats: DailyStats[],
		progress: ProgressRecord[],
		streakNow: number
	): Promise<void> {
		const unitIds = new Set(unitSummaries.map((u) => u.id));
		const logs = await getLogsSince(weekStartMs());
		const weekKeys = new Set(lastNDayKeys(7));
		recap = buildWeeklyRecap({
			logs,
			stats: allStats.filter((s) => weekKeys.has(s.date)),
			streak: streakNow,
			unitsDone: progress.filter((p) => p.status === 'completed' && unitIds.has(p.lessonId)).length,
			unitsTotal: unitSummaries.length
		});
	}

	async function loadTodayInputs(progress: ProgressRecord[]): Promise<void> {
		const [goal, passed] = await Promise.all([dailyGoalProgress(), passedAssessmentIds()]);
		const states = computeUnitStates(
			unitSummaries,
			Object.fromEntries(progress.map((p) => [p.lessonId, p])),
			passed
		);
		todayInputs = {
			goal,
			nextUnitId: unitSummaries.find((u) => states.get(u.id) === 'available')?.id ?? null
		};
	}

	const examCountdown = $derived.by(() => {
		if (!targetExamDate) return null;
		const days = Math.ceil(
			(new Date(targetExamDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
		);
		return days > 0 ? days : 0;
	});

	const weakestReviewMode = $derived.by(
		() => focusMode(weakestSkill?.skill ?? null, caps ?? { tts: ttsAvailable(), asr: false }).mode
	);

	onMount(async () => {
		try {
			const [
				settings,
				streakRecord,
				todayStat,
				progress,
				cardsCount,
				dueNow,
				rawAssessments,
				allStats,
				profiles
			] = await Promise.all([
				settingsRepo.getSettings(),
				streakRepo.getStreak(),
				statsRepo.getStats(todayKey()),
				progressRepo.getAllProgress(),
				srsRepo.countCards(),
				countDue(),
				assessmentsRepo.listAssessments(),
				statsRepo.getAllStats(),
				skillProfileRepo.getAllSkillProfiles()
			]);

			targetExamDate = settings.targetExamDate;
			fsrsWeights = settings.fsrsWeights;
			fsrsOptimizedReviewCount = settings.fsrsOptimizedReviewCount;
			reduceMotion = settings.reduceMotion;
			streak = effectiveStreak(streakRecord, todayKey());
			longestStreak = streakRecord.longestStreak;
			todayXp = todayStat.xp;
			progressRecords = progress;
			completed = progress.filter((p) => p.status === 'completed').length;
			totalCards = cardsCount;
			due = dueNow;
			shellChrome.dueCount = dueNow;
			assessments = [...rawAssessments].sort((a, b) => b.completedAt - a.completedAt);

			const statsByDate = new Map(allStats.map((s) => [s.date, s] as const));
			const keys = lastNDayKeys(7);
			weekXp = keys.map((date) => ({
				date,
				label: date.slice(5),
				xp: statsByDate.get(date)?.xp ?? 0
			}));
			weekReviewed = keys.reduce((sum, date) => sum + (statsByDate.get(date)?.reviewsDone ?? 0), 0);
			totalXp = allStats.reduce((sum, s) => sum + (s.xp ?? 0), 0);
			heatmap = lastNDayKeys(84).map((date) => ({ date, xp: statsByDate.get(date)?.xp ?? 0 }));
			focusedHeatIndex = Math.max(0, heatmap.length - 1);
			skillProfiles = profiles;
			try {
				await loadTodayInputs(progress);
			} catch (err) {
				console.error('Today card unavailable', err); // card stays hidden
			}
			try {
				await loadRecap(allStats, progress, streak);
			} catch (err) {
				console.error('Weekly postcard unavailable', err); // postcard stays hidden
			}
			void loadCaps().then((c) => (caps = c));
		} catch {
			// IndexedDB unavailable or a read failed: say so instead of showing a blank, zeroed page.
			loadError = true;
		}
	});

	const maxWeekXp = $derived(Math.max(1, ...weekXp.map((d) => d.xp)));

	function onHeatmapKeydown(event: KeyboardEvent, index: number) {
		if (heatmap.length === 0) return;
		let next: number | null = null;
		if (event.key === 'ArrowRight') next = Math.min(heatmap.length - 1, index + 7);
		else if (event.key === 'ArrowLeft') next = Math.max(0, index - 7);
		else if (event.key === 'ArrowDown') next = Math.min(heatmap.length - 1, index + 1);
		else if (event.key === 'ArrowUp') next = Math.max(0, index - 1);
		else if (event.key === 'Home') next = 0;
		else if (event.key === 'End') next = heatmap.length - 1;
		if (next === null || next === index) return;
		event.preventDefault();
		focusedHeatIndex = next;
		selectedHeatIndex = next;
		const btn = heatmapGridEl?.querySelector<HTMLButtonElement>(`[data-heat-index="${next}"]`);
		btn?.focus();
	}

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
			await settingsRepo.saveSettings({
				fsrsWeights: null,
				fsrsOptimizedAt: null,
				fsrsOptimizedReviewCount: 0
			});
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

		<!-- Unified KPI strip: Streak (+ longest), Today XP, Lessons, Cards, Due (+ review link) -->
		<ul class="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
			<li class="fp-stat-card">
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

			<li class="fp-stat-card">
				<span class="fp-stat-icon" style="color: var(--fp-saffron-text)">
					<Icon name="spark" size={20} />
				</span>
				<span class="fp-stat-num fp-serif">{todayXp}</span>
				<span class="fp-stat-lbl">{m.stat_xp()}</span>
			</li>

			<li class="fp-stat-card">
				<span class="fp-stat-icon" style="color: var(--fp-sage-text)">
					<Icon name="check" size={20} />
				</span>
				<span class="fp-stat-num fp-serif">{completed}</span>
				<span class="fp-stat-lbl">{m.stat_lessons()}</span>
			</li>

			<li class="fp-stat-card">
				<span class="fp-stat-icon" style="color: var(--fp-seine-text)">
					<Icon name="cards" size={20} />
				</span>
				<span class="fp-stat-num fp-serif">{totalCards}</span>
				<span class="fp-stat-lbl">{m.stat_cards()}</span>
			</li>

			<li class="fp-stat-card col-span-2 md:col-span-1">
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
			<section class="surface-card p-4 lg:col-span-2" aria-label={m.progress_xp_chart()}>
				<div class="flex flex-wrap items-baseline justify-between gap-2">
					<h2 class="text-sm font-semibold text-balance text-foreground">
						{m.progress_xp_chart()}
					</h2>
					<p class="fp-figure text-xs text-muted" aria-live="polite" data-testid="xp-bar-readout">
						{#if selectedXpDay}
							{selectedXpDay.date} · {m.settings_goal_xp({ xp: selectedXpDay.xp })}
						{:else}
							<span data-testid="weekly-reviews">
								{m.progress_weekly_reviews({ count: weekReviewed })}
							</span>
						{/if}
					</p>
				</div>
				{#if selectedXpDay}
					<p class="sr-only" data-testid="weekly-reviews">
						{m.progress_weekly_reviews({ count: weekReviewed })}
					</p>
				{/if}

				<div
					class="mt-4 flex items-end justify-between gap-1.5 md:gap-3"
					style="height: 10.5rem"
					data-testid="xp-chart"
				>
					{#each weekXp as day, i (day.date)}
						{@const active = selectedXpIndex === i}
						<button
							type="button"
							class="fp-xp-col flex h-full flex-1 flex-col items-center justify-end gap-1 rounded-lg px-0.5 py-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)] {active
								? 'bg-subtle'
								: ''}"
							aria-pressed={active}
							aria-label="{day.date}: {m.settings_goal_xp({ xp: day.xp })}"
							onclick={() => (selectedXpIndex = active ? null : i)}
						>
							<span
								class="fp-figure text-[11px] font-semibold {day.xp > 0
									? 'text-foreground'
									: 'text-muted'}"
							>
								{day.xp}
							</span>
							<span
								class="fp-progress-fill block w-full max-w-10 rounded-t bg-saffron {active
									? 'ring-2 ring-[var(--fp-ink)]'
									: ''}"
								style="height: {Math.max(4, (day.xp / maxWeekXp) * 108)}px"
								aria-hidden="true"
							></span>
							<span class="fp-figure text-[10px] text-muted md:text-xs">{day.label}</span>
						</button>
					{/each}
				</div>
			</section>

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
	</section>

	<section id="skills" class="fp-anchor-section mt-5 grid gap-4 lg:grid-cols-3">
		{#if skillProfiles.length > 0}
			<div class="surface-card p-4 lg:col-span-2" data-testid="skill-profile">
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
						{@const pct = (['A1', 'A2', 'B1', 'B2', 'C1'].indexOf(profile.estimatedLevel) + 1) * 20}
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

		<div class="space-y-4 {skillProfiles.length > 0 ? 'lg:col-span-1' : 'lg:col-span-3'}">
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
							<li class="flex justify-between gap-2 py-2">
								<span class="text-foreground">{assessmentLabel(a)}</span>
								<span class="fp-figure shrink-0 text-muted">{a.score}% · +{a.xpAwarded} XP</span>
							</li>
						{/each}
					</ul>
				</div>
			{/if}
		</div>
	</section>

	<section id="activity" class="fp-anchor-section mt-5">
		<div class="surface-card p-4">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<h2 class="fp-serif text-lg text-balance text-foreground" data-testid="heatmap-title">
					{m.progress_activity_title()}
				</h2>
				<div class="flex items-center gap-1.5 text-xs text-muted" aria-hidden="true">
					<span>{m.progress_heatmap_less()}</span>
					{#each HEAT_COLORS as swatch, level (level)}
						<span class="fp-heat-swatch" style="background: {swatch}"></span>
					{/each}
					<span>{m.progress_heatmap_more()}</span>
				</div>
			</div>

			<div
				bind:this={heatmapGridEl}
				class="fp-heatmap mt-3"
				role="group"
				aria-label={m.progress_heatmap_aria()}
				data-testid="heatmap-grid"
			>
				{#each heatmap as cell, i (cell.date)}
					{@const selected = selectedHeatIndex === i}
					<button
						type="button"
						class="fp-heat-cell fp-heat-cell--interactive {selected
							? 'fp-heat-cell--selected'
							: ''}"
						style="background: {HEAT_COLORS[heatLevel(cell.xp)]}"
						tabindex={focusedHeatIndex === i ? 0 : -1}
						aria-pressed={selected}
						aria-label="{cell.date}: {m.settings_goal_xp({ xp: cell.xp })}"
						data-testid="heatmap-cell"
						data-heat-index={i}
						onclick={() => {
							focusedHeatIndex = i;
							selectedHeatIndex = selected ? null : i;
						}}
						onkeydown={(e) => onHeatmapKeydown(e, i)}
					></button>
				{/each}
			</div>

			<p
				class="fp-figure mt-3 text-xs text-muted"
				role="status"
				aria-live="polite"
				data-testid="heatmap-readout"
			>
				{#if selectedHeatCell}
					{selectedHeatCell.date} · {m.settings_goal_xp({ xp: selectedHeatCell.xp })}
				{:else}
					{m.progress_heatmap_total({ xp: String(heatmapTotalXp) })}
				{/if}
			</p>
		</div>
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
	.fp-xp-col {
		border: 0;
		background: transparent;
		cursor: pointer;
		touch-action: manipulation;
	}
	.fp-heat-swatch {
		display: inline-block;
		width: 11px;
		height: 11px;
		border-radius: 2px;
		border: 1px solid color-mix(in srgb, var(--fp-ink) 12%, transparent);
	}
	.fp-heat-cell--interactive {
		padding: 0;
		cursor: pointer;
		touch-action: manipulation;
	}
	.fp-heat-cell--interactive:focus-visible,
	.fp-heat-cell--selected {
		outline: 2px solid var(--fp-ink);
		outline-offset: 1px;
	}
</style>
