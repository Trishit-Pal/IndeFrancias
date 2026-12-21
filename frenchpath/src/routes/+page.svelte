<script module lang="ts">
	// Session-scoped (survives navigating away and back, not a reload): "Not now" stays dismissed.
	let backupNudgeDismissed = false;
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import { listUnitSummaries } from '$lib/content/loader';
	import type { UnitSummary } from '$lib/content/schema';
	import { settingsRepo } from '$lib/db';
	import type {
		CefrLevel,
		LearningGoal,
		ProgressRecord,
		Settings,
		SkillProfileRecord
	} from '$lib/db/schema';
	import { loadHomeSnapshot } from '$lib/path/homeSnapshot';
	import {
		availableGates,
		computeUnitStates,
		delfUnlocked,
		delfB1Unlocked,
		delfB2Unlocked,
		dalfC1Unlocked,
		pickCurrentUnitId
	} from '$lib/lesson/progression';
	import { buildLockReasonDescriptorMap } from '$lib/lesson/gates';
	import {
		cocoProgress,
		formatGateLabel,
		formatLockReasonMap,
		formatNextDueLabel,
		formatSkillName
	} from '$lib/i18n/formatters';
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
	import { dailyGoalProgress, type DailyGoal } from '$lib/gamification/activity';
	import {
		ensurePersistence,
		isPersisted,
		migrateLegacyLastExport,
		shouldShowBackupNudge
	} from '$lib/pwa/persist';
	import { readOnboardedHint, setOnboardedHint } from '$lib/pwa/settingsMirrors';
	import { effectiveStreak } from '$lib/gamification/streak';
	import { todayKey } from '$lib/utils/date';
	import type OnboardingWizardComponent from '$lib/components/OnboardingWizard.svelte';
	import CoachTip from '$lib/components/CoachTip.svelte';
	import InfoBanner from '$lib/components/InfoBanner.svelte';
	import InstallAppBanner from '$lib/components/InstallAppBanner.svelte';
	import { suggestUnitForWeakSkill } from '$lib/gamification/adaptiveSuggestions';
	import { homeSubtitleForGoal } from '$lib/profile/goalCopy';
	import { logDevError } from '$lib/platform/logger';
	import * as m from '$lib/paraglide/messages';

	let units = $state<UnitSummary[]>([]);
	let progressById = $state<Record<string, ProgressRecord>>({});
	let due = $state(0);
	let streak = $state(0);
	let freezesAvailable = $state(3);
	let goal = $state<DailyGoal>({ xp: 0, goal: 30, met: false });
	let loaded = $state(false);
	let showBackupNudge = $state(false);
	let onboarded = $state(false);
	let loadedSettings = $state<Settings | null>(null);
	let hasExistingProgress = $state(false);
	let learningGoal = $state<LearningGoal>('general');
	let targetExamDate = $state<string | null>(null);
	let reduceMotion = $state(false);
	let passedIds = $state<Set<string>>(new Set());
	let nextReviewIn = $state<string | null>(null);
	let celebration = $state<CelebrationRequest | null>(null);
	let celebrationLevel = $state<'full' | 'minimal'>('full');
	let skillProfiles = $state<SkillProfileRecord[]>([]);
	let placedLevel = $state<CefrLevel | undefined>(undefined);
	let OnboardingWizard = $state<typeof OnboardingWizardComponent | null>(null);

	const states = $derived(computeUnitStates(units, progressById, passedIds, placedLevel));
	const lockReasons = $derived(
		formatLockReasonMap(buildLockReasonDescriptorMap(units, progressById, passedIds, placedLevel))
	);
	const openGates = $derived(availableGates(progressById, passedIds, placedLevel));
	const goalPercent = $derived(
		goal.goal === 0 ? 0 : Math.min(100, Math.round((goal.xp / goal.goal) * 100))
	);
	const homeSubtitle = $derived(homeSubtitleForGoal(learningGoal, targetExamDate));
	const a2Completed = $derived(delfUnlocked(passedIds, placedLevel));
	const b1Completed = $derived(delfB1Unlocked(passedIds, placedLevel));
	const b2Completed = $derived(delfB2Unlocked(passedIds, placedLevel));
	const c1ExamUnlocked = $derived(dalfC1Unlocked(passedIds, placedLevel));
	const currentUnitId = $derived(pickCurrentUnitId(units, states, placedLevel) ?? undefined);
	const pendingGate = $derived(
		openGates[0] ? { id: openGates[0].id, label: formatGateLabel(openGates[0]) } : null
	);
	const adaptiveTip = $derived.by(() => {
		const suggestion = suggestUnitForWeakSkill(units, skillProfiles, states);
		if (!suggestion) return null;
		const profile = skillProfiles.find((p) => p.skill === suggestion.skill);
		if (!profile) return suggestion.reason;
		return m.home_adaptive_suggestion({
			skill: formatSkillName(suggestion.skill),
			level: profile.estimatedLevel,
			unit: suggestion.unit.title
		});
	});

	// ── Riviera & Terracotta presentation state ──
	type Ritual = 'morning' | 'afternoon' | 'evening';
	function getRitual(): Ritual {
		const h = new Date().getHours();
		if (h < 12) return 'morning';
		if (h < 18) return 'afternoon';
		return 'evening';
	}
	// Time-of-day greeting is fixed for the session; no reactivity needed.
	const ritual = getRitual();

	// Coco companion grows with lifetime XP (laurel crown at Level 5, caps at 100% on Level 10).
	let totalXp = $state(0);
	const coco = $derived(cocoProgress(totalXp));
	const cocoLevel = $derived(coco.level);
	const cocoXpPercent = $derived(coco.percent);

	async function checkStreakMilestones(
		currentStreak: number,
		celebrated: number[]
	): Promise<number[]> {
		const milestones = [7, 30] as const;
		const newlyCelebrated: number[] = [];
		for (const milestone of milestones) {
			if (currentStreak >= milestone && !celebrated.includes(milestone)) {
				celebration = {
					event: milestone === 7 ? 'streak_7' : 'streak_30',
					title: m.celebration_streak_title({ days: String(milestone) }),
					subtitle: m.celebration_streak_subtitle()
				};
				newlyCelebrated.push(milestone);
			}
		}
		if (newlyCelebrated.length === 0) return celebrated;
		const saved = await settingsRepo.updateSettings((current) => ({
			celebratedMilestones: [
				...new Set([...(current.celebratedMilestones ?? []), ...newlyCelebrated])
			]
		}));
		return saved.celebratedMilestones ?? [];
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
			logDevError('home', 'load failed', error);
			loadError = true;
		} finally {
			loaded = true;
		}
	});

	async function loadHome() {
		const onbHintDone = readOnboardedHint();
		// On first visit, load settings + OnboardingWizard in parallel and paint immediately
		// without waiting on 7 empty IndexedDB stores or navigator.storage.persisted().
		if (!onbHintDone) {
			const [s, mod] = await Promise.all([
				settingsRepo.getSettings(),
				import('$lib/components/OnboardingWizard.svelte')
			]);
			if (!s.onboarded) {
				loadedSettings = s;
				onboarded = false;
				reduceMotion = s.reduceMotion;
				OnboardingWizard = mod.default;
				return;
			}
		}

		const snap = await loadHomeSnapshot();
		const s = await migrateLegacyLastExport(snap.settings);
		totalXp = snap.totalXp;

		loadedSettings = s;
		hasExistingProgress = snap.cardCount > 0 || snap.progress.some((p) => p.status === 'completed');
		onboarded = s.onboarded;
		if (s.onboarded) {
			units = listUnitSummaries();
			setOnboardedHint(true);
		} else {
			const mod = await import('$lib/components/OnboardingWizard.svelte');
			OnboardingWizard = mod.default;
			reduceMotion = s.reduceMotion;
			return;
		}
		placedLevel = s.placedLevel;
		learningGoal = s.learningGoal;
		targetExamDate = s.targetExamDate;
		reduceMotion = s.reduceMotion;
		celebrationLevel = s.celebrationLevel;
		progressById = Object.fromEntries(snap.progress.map((p) => [p.lessonId, p]));
		due = snap.dueCount;
		shellChrome.dueCount = snap.dueCount;
		// Shown value is recomputed for today; the stored record is untouched.
		const shownStreak = effectiveStreak(snap.streak, todayKey());
		streak = shownStreak;
		freezesAvailable = snap.streak.freezesAvailable;
		goal = snap.goal;
		passedIds = snap.passedIds;
		skillProfiles = snap.skillProfiles;
		nextReviewIn = formatNextDueLabel(snap.nextDue);
		loaded = true;

		// Non-blocking post-paint checks so persistence/celebration probes never delay first paint.
		void checkStreakMilestones(shownStreak, s.celebratedMilestones ?? []);
		void isPersisted()
			.then((persisted) => {
				showBackupNudge =
					!backupNudgeDismissed &&
					shouldShowBackupNudge({
						persisted,
						lastExportAt: s.lastExportAt,
						hasProgress: hasExistingProgress,
						now: Date.now()
					});
			})
			.catch((error) => logDevError('home', 'persistence check failed', error));
	}

	async function finishOnboarding(
		profile: Partial<Settings>,
		options?: { redirectToPlacement?: boolean }
	) {
		onboarded = true;
		if (profile.learningGoal) learningGoal = profile.learningGoal;
		if (profile.targetExamDate !== undefined) targetExamDate = profile.targetExamDate;
		loadedSettings = await settingsRepo.saveSettings(profile);
		placedLevel = loadedSettings.placedLevel;
		goal = await dailyGoalProgress();
		void ensurePersistence();
		if (options?.redirectToPlacement) {
			await goto(resolve('/placement'));
			return;
		}
		// First-time learners launch straight into Unit 1; returning learners who re-ran setup stay on Home.
		if (!hasExistingProgress) {
			if (units.length === 0) units = listUnitSummaries();
			const first = currentUnitId ?? units[0]?.id;
			if (first) await goto(resolve('/learn/[unitId]', { unitId: first }));
		}
	}
</script>

<svelte:head><title>FrenchPath — {m.nav_learn()}</title></svelte:head>

<!-- Today's streak figures rendered inside the voyage hero so a phone shows them without scrolling. -->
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
		class="fp-stat-badge fp-stat-badge--ice min-h-11 min-w-11 cursor-pointer justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]"
		title={m.home_streak_freezes()}
		aria-expanded={showFreezeInfo}
		data-testid="freezes-badge"
		onclick={() => (showFreezeInfo = !showFreezeInfo)}
	>
		<span aria-hidden="true"><Icon name="snowflake" size={14} /></span>
		<span class="fp-figure">{freezesAvailable}</span>
		<span class="sr-only">{m.home_streak_freezes()}</span>
	</button>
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
		<header class="flex items-center gap-3">
			<img
				src="/icon.svg"
				alt=""
				width="40"
				height="40"
				class="h-10 w-10 shrink-0 rounded-[10px]"
			/>
			<div class="min-w-0">
				<h1 class="fp-display-lg text-balance text-foreground">FrenchPath</h1>
				<p class="text-sm text-muted">{m.home_subtitle()}</p>
			</div>
		</header>
		<p class="sr-only" role="status">{m.common_loading()}</p>
		<div class="fp-skeleton mt-6 h-40 w-full"></div>
		<div class="fp-skeleton mt-4 h-24 w-full"></div>
	</main>
{:else if loadError}
	<main class="page-shell">
		<h1 class="fp-display-md text-foreground">FrenchPath</h1>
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
		<OnboardingWizard
			onComplete={finishOnboarding}
			{reduceMotion}
			initialSettings={loadedSettings}
		/>
	</div>
{:else}
	<div class="relative isolate">
		<JourneySky />
		<main class="page-shell">
			<header class="fp-home-mobile-header flex flex-wrap items-center justify-between gap-4">
				<div class="flex items-center gap-3">
					<img src="/icon.svg" alt="" class="h-10 w-10 shrink-0 rounded-[10px]" />
					<div class="min-w-0">
						<h1 class="fp-display-lg text-balance text-foreground">FrenchPath</h1>
						<p class="text-sm text-muted">{homeSubtitle}</p>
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

			{#if pendingGate}
				<div class="mt-4">
					<GateBanner reason={m.gate_banner_reason({ label: pendingGate.label })} />
				</div>
			{/if}

			<div class="fp-home-layout mt-4 flex flex-col gap-6 md:mt-2">
				<div class="fp-home-companion order-2">
					<!-- Time-of-day ritual greeting -->
					<div class="fp-home-ritual">
						<DailyRitual {ritual} />
					</div>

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
								<h2 class="fp-serif text-[17px] font-semibold text-foreground">
									{m.home_daily_goal()}
								</h2>
								<p class="fp-figure mt-0.5 text-xs text-muted" data-testid="daily-goal">
									{goal.xp} / {goal.goal} XP {goal.met ? '✓' : ''}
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

					<WeakSkillChips initialProfiles={skillProfiles} />

					{#if adaptiveTip}
						<CoachTip tip={adaptiveTip} />
					{/if}

					<InstallAppBanner />

					<a
						href={resolve('/lexicon')}
						class="surface-card flex min-h-11 items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-foreground transition hover:border-primary/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]"
						data-testid="home-lexicon-link"
					>
						<span class="inline-flex items-center gap-2.5">
							<Icon name="cards" size={16} class="shrink-0 text-primary" />
							{m.lexicon_open_link()}
						</span>
						<Icon name="chevron-right" size={16} class="shrink-0 text-muted" />
					</a>

					{#if a2Completed || b1Completed || b2Completed || c1ExamUnlocked}
						<section class="surface-card p-4" aria-label={m.home_mock_exams()}>
							<h2 class="fp-serif mb-2 text-sm font-semibold">{m.home_mock_exams()}</h2>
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

				<section class="fp-home-path order-1 min-w-0">
					<div class="fp-home-path-head mb-3 flex flex-wrap items-baseline justify-between gap-2">
						<div>
							<p class="fp-eyebrow text-primary" lang="fr">Le Voyage</p>
							<h2 class="fp-serif text-2xl text-balance text-foreground">{m.home_your_path()}</h2>
						</div>
						<p class="hidden text-xs text-muted md:block">{homeSubtitle}</p>
					</div>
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

<style>
	/* Tablet & desktop already display brand mark in desktop-header; landscape phone compacts for CTA-above-fold. */
	@media (min-width: 768px) and (min-height: 501px) {
		.fp-home-mobile-header {
			position: absolute;
			width: 1px;
			height: 1px;
			padding: 0;
			margin: -1px;
			overflow: hidden;
			clip: rect(0, 0, 0, 0);
			white-space: nowrap;
			border: 0;
		}
	}
	@media (orientation: landscape) and (max-height: 500px) {
		.fp-home-mobile-header {
			position: absolute;
			width: 1px;
			height: 1px;
			padding: 0;
			margin: -1px;
			overflow: hidden;
			clip: rect(0, 0, 0, 0);
			white-space: nowrap;
			border: 0;
		}
		.fp-home-layout {
			margin-top: 0;
			gap: 1rem;
		}
		.fp-home-path-head {
			margin-bottom: 0.5rem;
		}
	}

	.fp-home-companion {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		min-width: 0;
	}
	/* 768–1179px (tablets & compact laptops): full-width 6-city VoyageMap above a balanced 2-col companion bento. */
	@media (min-width: 768px) and (max-width: 1179px) {
		.fp-home-companion {
			display: grid;
			grid-template-columns: repeat(2, minmax(0, 1fr));
			align-items: start;
			gap: 1rem;
		}
		.fp-home-ritual {
			grid-column: 1 / -1;
		}
	}
	/* >=1180px (wide laptops, desktops, ultrawides): airy 2-column studio with roomy 800px+ VoyageMap. */
	@media (min-width: 1180px) and (min-height: 501px) {
		.fp-home-layout {
			display: grid;
			grid-template-columns: minmax(0, 1fr) minmax(0, 2.3fr);
			align-items: start;
			gap: 1.75rem;
		}
		.fp-home-companion {
			order: 1;
		}
		.fp-home-path {
			order: 2;
		}
	}
</style>
