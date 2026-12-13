<script module lang="ts">
	// Session-scoped (survives navigating away and back, not a reload): "Not now" stays dismissed.
	let backupNudgeDismissed = false;
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import { listUnitSummaries } from '$lib/content/loader';
	import {
		progressRepo,
		streakRepo,
		settingsRepo,
		skillProfileRepo,
		srsRepo,
		statsRepo
	} from '$lib/db';
	import type { ProgressRecord } from '$lib/db/schema';
	import { countDue } from '$lib/srs/queue';
	import { passedAssessmentIds } from '$lib/assessment/checkpoint';
	import {
		availableGates,
		buildLockReasonMap,
		computeUnitStates,
		delfUnlocked,
		delfB1Unlocked,
		delfB2Unlocked,
		dalfC1Unlocked
	} from '$lib/lesson/progression';
	import VoyageMap from '$lib/path/VoyageMap.svelte';
	import { shellChrome } from '$lib/shell/chrome.svelte';
	import JourneySky from '$lib/path/JourneySky.svelte';
	import DailyRitual from '$lib/components/DailyRitual.svelte';
	import CharacterCoco from '$lib/components/CharacterCoco.svelte';
	import GateBanner from '$lib/components/GateBanner.svelte';
	import WeakSkillChips from '$lib/components/WeakSkillChips.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import CelebrationOverlay from '$lib/celebration/CelebrationOverlay.svelte';
	import type { CelebrationRequest } from '$lib/celebration/orchestrator';
	import { getNextDueMs } from '$lib/srs/queue';
	import { dailyGoalProgress, type DailyGoal } from '$lib/gamification/activity';
	import {
		ensurePersistence,
		isPersisted,
		migrateLegacyLastExport,
		shouldShowBackupNudge
	} from '$lib/pwa/persist';
	import { effectiveStreak } from '$lib/gamification/streak';
	import { todayKey } from '$lib/utils/date';
	import type OnboardingWizardComponent from '$lib/components/OnboardingWizard.svelte';
	import CoachTip from '$lib/components/CoachTip.svelte';
	import InfoBanner from '$lib/components/InfoBanner.svelte';
	import { suggestUnitForWeakSkill } from '$lib/gamification/adaptiveSuggestions';
	import type { SkillProfileRecord } from '$lib/db/schema';
	import { homeSubtitleForGoal } from '$lib/profile/goalCopy';
	import * as m from '$lib/paraglide/messages';

	const units = listUnitSummaries();
	let progressById = $state<Record<string, ProgressRecord>>({});
	let due = $state(0);
	let streak = $state(0);
	let freezesAvailable = $state(3);
	let goal = $state<DailyGoal>({ xp: 0, goal: 30, met: false });
	let loaded = $state(false);
	let showBackupNudge = $state(false);
	let onboarded = $state(false);
	let learningGoal = $state<import('$lib/db/schema').LearningGoal>('general');
	let targetExamDate = $state<string | null>(null);
	let reduceMotion = $state(false);
	let passedIds = $state<Set<string>>(new Set());
	let nextReviewIn = $state<string | null>(null);
	let celebration = $state<CelebrationRequest | null>(null);
	let celebrationLevel = $state<'full' | 'minimal'>('full');
	let skillProfiles = $state<SkillProfileRecord[]>([]);
	let OnboardingWizard = $state<typeof OnboardingWizardComponent | null>(null);

	const states = $derived(computeUnitStates(units, progressById, passedIds));
	const lockReasons = $derived(buildLockReasonMap(units, progressById, passedIds));
	const openGates = $derived(availableGates(progressById, passedIds));
	const goalPercent = $derived(
		goal.goal === 0 ? 0 : Math.min(100, Math.round((goal.xp / goal.goal) * 100))
	);
	const homeSubtitle = $derived(homeSubtitleForGoal(learningGoal, targetExamDate));
	const a2Completed = $derived(delfUnlocked(passedIds));
	const b1Completed = $derived(delfB1Unlocked(passedIds));
	const b2Completed = $derived(delfB2Unlocked(passedIds));
	const c1ExamUnlocked = $derived(dalfC1Unlocked(passedIds));
	const currentUnitId = $derived(
		units.find((u) => (states.get(u.id) ?? 'locked') === 'available')?.id
	);
	const pendingGate = $derived(openGates[0] ?? null);
	const adaptiveTip = $derived(
		suggestUnitForWeakSkill(units, skillProfiles, states)?.reason ?? null
	);

	// ── Le Grand Voyage presentation state ──
	type Ritual = 'morning' | 'afternoon' | 'evening';
	function getRitual(): Ritual {
		const h = new Date().getHours();
		if (h < 12) return 'morning';
		if (h < 18) return 'afternoon';
		return 'evening';
	}
	// Time-of-day greeting is fixed for the session; no reactivity needed.
	const ritual = getRitual();

	// Coco companion grows with lifetime XP, same as the Progress page (chef hat at Lvl 5).
	let totalXp = $state(0);
	const cocoLevel = $derived(Math.min(10, Math.floor(totalXp / 250) + 1));
	const cocoXpPercent = $derived(((totalXp % 250) / 250) * 100);

	async function checkStreakMilestones(
		currentStreak: number,
		celebrated: number[]
	): Promise<number[]> {
		const milestones = [7, 30] as const;
		let updated = [...celebrated];
		for (const milestone of milestones) {
			if (currentStreak >= milestone && !updated.includes(milestone)) {
				celebration = {
					event: milestone === 7 ? 'streak_7' : 'streak_30',
					title: m.celebration_streak_title({ days: String(milestone) }),
					subtitle: m.celebration_streak_subtitle()
				};
				updated = [...updated, milestone];
			}
		}
		if (updated.length !== celebrated.length) {
			await settingsRepo.saveSettings({ celebratedMilestones: updated });
		}
		return updated;
	}

	let loadError = $state(false);
	let showFreezeInfo = $state(false);

	// The wizard replaces the path. Hide the tab bar so leaving cannot throw the step away.
	$effect(() => {
		shellChrome.hideNav = loaded && !loadError && !onboarded;
		return () => {
			shellChrome.hideNav = false;
		};
	});

	onMount(async () => {
		try {
			await loadHome();
		} catch (error) {
			// IndexedDB unavailable or corrupt read: show a recoverable error, never a blank page.
			console.error('[home] load failed', error);
			loadError = true;
		} finally {
			loaded = true;
		}
	});

	async function loadHome() {
		const [
			s,
			all,
			dueCount,
			streakRecord,
			goalProgress,
			passed,
			profiles,
			nextDue,
			cardCount,
			allStats
		] = await Promise.all([
			settingsRepo.getSettings().then(migrateLegacyLastExport),
			progressRepo.getAllProgress(),
			countDue(),
			streakRepo.getStreak(),
			dailyGoalProgress(),
			passedAssessmentIds(),
			skillProfileRepo.getAllSkillProfiles(),
			getNextDueMs(),
			srsRepo.countCards(),
			statsRepo.getAllStats()
		]);
		totalXp = allStats.reduce((sum, day) => sum + (day.xp ?? 0), 0);

		onboarded = s.onboarded;
		learningGoal = s.learningGoal;
		targetExamDate = s.targetExamDate;
		reduceMotion = s.reduceMotion;
		celebrationLevel = s.celebrationLevel;
		progressById = Object.fromEntries(all.map((p) => [p.lessonId, p]));
		due = dueCount;
		shellChrome.dueCount = dueCount;
		// Shown value is recomputed for today; the stored record is untouched.
		const shownStreak = effectiveStreak(streakRecord, todayKey());
		streak = shownStreak;
		freezesAvailable = streakRecord.freezesAvailable;
		goal = goalProgress;
		passedIds = passed;
		skillProfiles = profiles;
		nextReviewIn = nextDue;
		await checkStreakMilestones(shownStreak, s.celebratedMilestones ?? []);
		showBackupNudge =
			!backupNudgeDismissed &&
			shouldShowBackupNudge({
				persisted: await isPersisted(),
				lastExportAt: s.lastExportAt,
				hasProgress: cardCount > 0 || all.some((p) => p.status === 'completed'),
				now: Date.now()
			});
		if (!s.onboarded) {
			const mod = await import('$lib/components/OnboardingWizard.svelte');
			OnboardingWizard = mod.default;
		}
	}

	async function finishOnboarding(profile: Partial<import('$lib/db/schema').Settings>) {
		onboarded = true;
		if (profile.learningGoal) learningGoal = profile.learningGoal;
		if (profile.targetExamDate !== undefined) targetExamDate = profile.targetExamDate;
		await settingsRepo.saveSettings(profile);
		goal = await dailyGoalProgress();
		void ensurePersistence();
		// Hand off straight into the first lesson: the wizard's "start" means start.
		// Awaited: the wizard calls setLocale() (a reload) right after this resolves,
		// so the URL must already be the lesson's.
		const first = currentUnitId ?? units[0]?.id;
		if (first) await goto(resolve('/learn/[unitId]', { unitId: first }));
	}
</script>

<svelte:head><title>FrenchPath — Learn French</title></svelte:head>

<!-- Today's figures, rendered inside the voyage hero so a phone shows them without scrolling. -->
{#snippet heroStats()}
	<span
		class="fp-stat-badge fp-stat-badge--fire"
		role="img"
		aria-label={m.home_streak_label({ count: String(streak) })}
		data-testid="streak-badge"
	>
		<span class="fp-flame" aria-hidden="true"><Icon name="flame" size={14} /></span>
		<span class="fp-figure">{streak}</span>
	</span>
	<button
		type="button"
		class="fp-stat-badge fp-stat-badge--ice cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]"
		title={m.home_streak_freezes()}
		aria-expanded={showFreezeInfo}
		data-testid="freezes-badge"
		onclick={() => (showFreezeInfo = !showFreezeInfo)}
	>
		<span aria-hidden="true"><Icon name="snowflake" size={14} /></span>
		<span class="fp-figure">{freezesAvailable}</span>
		<span class="sr-only">{m.home_streak_freezes()}</span>
	</button>
	<span class="fp-figure text-xs text-muted" data-testid="daily-goal">
		{goal.xp} / {goal.goal} XP {goal.met ? '✓' : ''}
	</span>
	{#if showFreezeInfo}
		<div class="basis-full pt-1">
			<InfoBanner variant="note" class="text-xs" data-testid="freeze-info-banner">
				{m.home_freeze_explain()}
			</InfoBanner>
		</div>
	{/if}
{/snippet}

{#if !loaded}
	<main class="page-shell" aria-busy="true">
		<p class="sr-only" role="status">{m.common_loading()}</p>
		<div class="fp-skeleton h-8 w-44"></div>
		<div class="fp-skeleton mt-6 h-40 w-full"></div>
		<div class="fp-skeleton mt-4 h-24 w-full"></div>
	</main>
{:else if loadError}
	<main class="page-shell">
		<InfoBanner variant="error" role="alert" class="mt-2">
			<p>{m.home_load_error()}</p>
			<button type="button" class="btn-secondary mt-3 text-sm" onclick={() => location.reload()}>
				{m.common_retry()}
			</button>
		</InfoBanner>
	</main>
{:else if !onboarded && OnboardingWizard}
	<!-- relative + isolate: the sky sits at z-index -1 inside this box, above the body paint. -->
	<div class="relative isolate">
		<JourneySky />
		<OnboardingWizard onComplete={finishOnboarding} {reduceMotion} />
	</div>
{:else}
	<div class="relative isolate">
		<JourneySky />
		<main class="page-shell">
			<header class="flex flex-wrap items-center justify-between gap-4">
				<div class="flex items-center gap-3">
					<img src="/icon.svg" alt="" class="h-10 w-10 rounded-lg shadow-sm lg:hidden" />
					<div>
						<h1 class="fp-display-lg text-balance text-foreground lg:sr-only">FrenchPath</h1>
						<p class="text-sm text-muted lg:sr-only">{homeSubtitle}</p>
					</div>
				</div>
			</header>

			{#if showBackupNudge}
				<InfoBanner variant="note" class="mt-4" role="note">
					<p data-testid="backup-nudge">{m.home_backup_nudge()}</p>
					<div class="mt-2 flex flex-wrap gap-2">
						<a href="{resolve('/settings')}#backup" class="btn-secondary text-sm">
							{m.home_backup_nudge_cta()}
						</a>
						<button
							type="button"
							class="btn-secondary text-sm"
							onclick={() => {
								backupNudgeDismissed = true;
								showBackupNudge = false;
							}}
						>
							{m.home_backup_nudge_dismiss()}
						</button>
					</div>
				</InfoBanner>
			{/if}

			<div
				class="mt-5 flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-6"
			>
				<div class="order-2 space-y-4 lg:order-1">
					<!-- Time-of-day ritual greeting -->
					<DailyRitual {ritual} />

					<!-- Compact daily goal + Coco companion card -->
					<section
						class="surface-card space-y-4 p-4"
						aria-label={m.home_daily_goal()}
						data-testid="home-companion-card"
					>
						<div class="flex items-center gap-4">
							<div
								class="fp-goal-ring"
								style="--pct:{goalPercent}%"
								role="progressbar"
								aria-label={m.home_daily_goal()}
								aria-valuenow={goal.xp}
								aria-valuemin="0"
								aria-valuemax={goal.goal}
							>
								<span class="fp-goal-ring-value fp-serif">{goal.xp}</span>
							</div>
							<div class="min-w-0">
								<p class="fp-serif text-[17px] font-semibold text-foreground">
									{m.home_daily_goal()}
								</p>
								<p class="fp-figure mt-0.5 text-xs text-muted">
									{goal.xp} / {goal.goal} XP
								</p>
							</div>
						</div>

						<div class="flex items-center gap-3 border-t border-border pt-3">
							<CharacterCoco size="sm" animate={!reduceMotion} level={cocoLevel} />
							<div class="min-w-0 flex-1">
								<p class="fp-serif text-sm text-foreground">
									{m.home_coco_level({ level: String(cocoLevel) })}
								</p>
								<div class="fp-progress-bar mt-1.5">
									<div
										class="fp-progress-fill"
										role="progressbar"
										aria-label={m.home_coco_level({ level: String(cocoLevel) })}
										aria-valuenow={Math.round(cocoXpPercent)}
										aria-valuemin={0}
										aria-valuemax={100}
										style="width:{cocoXpPercent}%"
									></div>
								</div>
							</div>
						</div>
					</section>

					{#if nextReviewIn}
						<p class="text-sm text-muted" data-testid="next-review">
							{m.home_next_review({ time: nextReviewIn })}
						</p>
					{/if}

					{#if pendingGate}
						<GateBanner reason={m.gate_banner_reason({ label: pendingGate.label })} />
					{/if}

					<WeakSkillChips />

					{#if adaptiveTip}
						<CoachTip tip={adaptiveTip} />
					{/if}

					{#if a2Completed || b1Completed || b2Completed || c1ExamUnlocked}
						<section class="surface-card p-4" aria-label={m.home_mock_exams()}>
							<p class="fp-serif mb-2 text-sm font-semibold">{m.home_mock_exams()}</p>
							<div class="space-y-2">
								{#if a2Completed}
									<a
										href={resolve('/exam/delf-a2')}
										class="flex min-h-11 items-center justify-between rounded-lg border border-primary/30 px-3 py-2 text-sm font-semibold text-primary transition hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]"
										data-testid="delf-card"
									>
										<span class="inline-flex items-center gap-2">
											<Icon name="award" size={16} class="shrink-0" />
											{m.delf_title()}
										</span>
										<Icon name="chevron-right" size={16} />
									</a>
								{/if}
								{#if b1Completed}
									<a
										href={resolve('/exam/delf-b1')}
										class="flex min-h-11 items-center justify-between rounded-lg border border-primary/30 px-3 py-2 text-sm font-semibold text-primary transition hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]"
										data-testid="delf-b1-card"
									>
										<span class="inline-flex items-center gap-2">
											<Icon name="award" size={16} class="shrink-0" />
											{m.home_mock_exam_label({ exam: 'DELF B1' })}
										</span>
										<Icon name="chevron-right" size={16} />
									</a>
								{/if}
								{#if b2Completed}
									<a
										href={resolve('/exam/delf-b2')}
										class="flex min-h-11 items-center justify-between rounded-lg border border-primary/30 px-3 py-2 text-sm font-semibold text-primary transition hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]"
										data-testid="delf-b2-card"
									>
										<span class="inline-flex items-center gap-2">
											<Icon name="award" size={16} class="shrink-0" />
											{m.home_mock_exam_label({ exam: 'DELF B2' })}
										</span>
										<Icon name="chevron-right" size={16} />
									</a>
								{/if}
								{#if c1ExamUnlocked}
									<a
										href={resolve('/exam/dalf-c1')}
										class="flex min-h-11 items-center justify-between rounded-lg border border-primary/30 px-3 py-2 text-sm font-semibold text-primary transition hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]"
										data-testid="dalf-c1-card"
									>
										<span class="inline-flex items-center gap-2">
											<Icon name="award" size={16} class="shrink-0" />
											{m.home_mock_exam_label({ exam: 'DALF C1' })}
										</span>
										<Icon name="chevron-right" size={16} />
									</a>
								{/if}
							</div>
						</section>
					{/if}
				</div>

				<section class="order-1 lg:order-2">
					<h2 class="fp-serif mb-2 text-2xl text-balance">Le Voyage</h2>
					<VoyageMap
						{units}
						{states}
						{lockReasons}
						{currentUnitId}
						{pendingGate}
						{reduceMotion}
						dueCount={due}
						stats={heroStats}
					/>
				</section>
			</div>
		</main>
	</div>
{/if}

<CelebrationOverlay
	request={celebration}
	{celebrationLevel}
	{reduceMotion}
	onDismiss={() => (celebration = null)}
/>
