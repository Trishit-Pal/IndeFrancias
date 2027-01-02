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
	import HomeBanners from '$lib/path/HomeBanners.svelte';
	import HomeCompanionRail from '$lib/path/HomeCompanionRail.svelte';
	import { shellChrome } from '$lib/shell/chrome.svelte';
	import JourneySky from '$lib/path/JourneySky.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import CelebrationOverlay from '$lib/celebration/CelebrationOverlay.svelte';
	import type { CelebrationRequest } from '$lib/celebration/orchestrator';
	import { dailyGoalProgress, type DailyGoal } from '$lib/gamification/activity';
	import {
		ensurePersistence,
		isIosWebKitBrowserTab,
		isPersisted,
		migrateLegacyLastExport,
		shouldShowBackupNudge
	} from '$lib/pwa/persist';
	import { readOnboardedHint, setOnboardedHint } from '$lib/pwa/settingsMirrors';
	import { effectiveStreak } from '$lib/gamification/streak';
	import { todayKey } from '$lib/utils/date';
	import type OnboardingWizardComponent from '$lib/components/OnboardingWizard.svelte';
	import InfoBanner from '$lib/components/InfoBanner.svelte';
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
	let iosBrowserTab = $state(false);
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

	type Ritual = 'morning' | 'afternoon' | 'evening';
	function getRitual(): Ritual {
		const h = new Date().getHours();
		if (h < 12) return 'morning';
		if (h < 18) return 'afternoon';
		return 'evening';
	}
	const ritual = getRitual();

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
			logDevError('home', 'load failed', error);
			loadError = true;
		} finally {
			loaded = true;
		}
	});

	async function loadHome() {
		const onbHintDone = readOnboardedHint();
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
		const shownStreak = effectiveStreak(snap.streak, todayKey());
		streak = shownStreak;
		freezesAvailable = snap.streak.freezesAvailable;
		goal = snap.goal;
		passedIds = snap.passedIds;
		skillProfiles = snap.skillProfiles;
		nextReviewIn = formatNextDueLabel(snap.nextDue);
		iosBrowserTab = isIosWebKitBrowserTab();
		loaded = true;

		void checkStreakMilestones(shownStreak, s.celebratedMilestones ?? []);
		void isPersisted()
			.then((persisted) => {
				showBackupNudge =
					!backupNudgeDismissed &&
					shouldShowBackupNudge({
						persisted,
						lastExportAt: s.lastExportAt,
						hasProgress: hasExistingProgress,
						now: Date.now(),
						iosBrowserTab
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
		if (!hasExistingProgress) {
			if (units.length === 0) units = listUnitSummaries();
			const first = currentUnitId ?? units[0]?.id;
			if (first) await goto(resolve('/learn/[unitId]', { unitId: first }));
		}
	}
</script>

<svelte:head><title>FrenchPath — {m.nav_learn()}</title></svelte:head>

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

			<HomeBanners
				{showBackupNudge}
				{iosBrowserTab}
				pendingGateLabel={pendingGate?.label ?? null}
				onDismissBackupNudge={() => {
					backupNudgeDismissed = true;
					showBackupNudge = false;
				}}
			/>

			<div class="fp-home-layout mt-4 flex flex-col gap-6 md:mt-2">
				<HomeCompanionRail
					{ritual}
					{goal}
					{goalPercent}
					{cocoLevel}
					{cocoXpPercent}
					{reduceMotion}
					{nextReviewIn}
					{skillProfiles}
					{adaptiveTip}
					{a2Completed}
					{b1Completed}
					{b2Completed}
					{c1ExamUnlocked}
				/>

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
	@media (min-width: 1024px) and (min-height: 501px) {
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
	@media (min-width: 1180px) and (min-height: 501px) {
		.fp-home-layout {
			display: grid;
			grid-template-columns: minmax(0, 1fr) minmax(0, 2.3fr);
			align-items: start;
			gap: 1.75rem;
		}
		.fp-home-path {
			order: 2;
		}
	}
</style>
