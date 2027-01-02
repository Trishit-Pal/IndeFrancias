<script lang="ts">
	import { tick, untrack } from 'svelte';
	import Icon from '$lib/components/Icon.svelte';
	import * as m from '$lib/paraglide/messages';
	import {
		type NativeLanguage,
		type LearningGoal,
		type DailyGoalPreset,
		xpFromPreset,
		NATIVE_TO_UI
	} from '$lib/profile/types';
	import type { Settings, DifficultyTier } from '$lib/db/schema';
	import { getLocale, setLocale } from '$lib/paraglide/runtime';
	import { defaultNativeLanguage } from '$lib/i18n/languages';
	import OnboardingWelcomeStep from './OnboardingWelcomeStep.svelte';
	import OnboardingPlanStep from './OnboardingPlanStep.svelte';
	import CharacterCoco from './CharacterCoco.svelte';
	import InfoBanner from './InfoBanner.svelte';

	let {
		onComplete,
		reduceMotion = false,
		initialSettings = null
	}: {
		onComplete: (
			profile: Partial<Settings>,
			options?: { redirectToPlacement?: boolean }
		) => void | Promise<void>;
		reduceMotion?: boolean;
		initialSettings?: Settings | null;
	} = $props();

	const STEPS = ['welcome', 'plan', 'ready'] as const;
	type Step = (typeof STEPS)[number];

	let step = $state<Step>('welcome');
	let headingEl = $state<HTMLElement | null>(null);
	let finishing = $state(false);
	let saveError = $state(false);
	let languageTouched = $state(false);

	async function focusStepHeading() {
		await tick();
		headingEl?.focus();
	}

	const seed = untrack(() => initialSettings);
	let nativeLanguage = $state<NativeLanguage>(
		seed?.nativeLanguage ?? defaultNativeLanguage(getLocale())
	);
	let learningGoal = $state<LearningGoal>(seed?.learningGoal ?? 'general');
	let targetExamDate = $state(seed?.targetExamDate ?? '');
	let dailyGoalPreset = $state<DailyGoalPreset>(seed?.dailyGoalPreset ?? 'regular');
	let difficultyTier = $state<DifficultyTier>(seed?.difficultyTier ?? 'regular');

	const stepIndex = $derived(STEPS.indexOf(step));

	function next() {
		const i = STEPS.indexOf(step);
		if (i < STEPS.length - 1) {
			saveError = false;
			step = STEPS[i + 1]!;
			void focusStepHeading();
		}
	}

	function back() {
		const i = STEPS.indexOf(step);
		if (i > 0) {
			saveError = false;
			step = STEPS[i - 1]!;
			void focusStepHeading();
		}
	}

	async function finish(redirectToPlacement = false) {
		if (finishing) return;
		finishing = true;
		saveError = false;
		const currentLocale = getLocale();
		const uiLanguage = languageTouched
			? (NATIVE_TO_UI[nativeLanguage] ?? currentLocale)
			: currentLocale;
		try {
			await onComplete(
				{
					nativeLanguage,
					learningGoal,
					targetExamDate: targetExamDate || null,
					dailyGoalPreset,
					dailyGoalXp: xpFromPreset(dailyGoalPreset),
					showFrenchTips: initialSettings?.showFrenchTips ?? true,
					celebrationLevel: initialSettings?.celebrationLevel ?? 'full',
					difficultyTier,
					uiLanguage,
					onboarded: true
				},
				redirectToPlacement ? { redirectToPlacement: true } : undefined
			);
			if (uiLanguage !== currentLocale) {
				setLocale(uiLanguage);
			}
		} catch {
			saveError = true;
		} finally {
			finishing = false;
		}
	}
</script>

<main
	class="page-shell fp-onb-shell flex flex-col justify-center py-6"
	data-testid="onboarding-wizard"
>
	<div
		class="mb-5 flex justify-center gap-2"
		role="progressbar"
		aria-label={m.onboarding_step_progress({
			current: String(stepIndex + 1),
			total: String(STEPS.length)
		})}
		aria-valuemin={1}
		aria-valuemax={STEPS.length}
		aria-valuenow={stepIndex + 1}
		aria-valuetext="{stepIndex + 1} / {STEPS.length}"
	>
		{#each STEPS as s, i (s)}
			<span
				class="h-1.5 w-12 rounded-full transition-colors {i <= stepIndex
					? 'bg-primary'
					: 'bg-border'}"
			></span>
		{/each}
	</div>

	{#key step}
		<div class="mx-auto w-full max-w-xl">
			{#if step === 'welcome'}
				<OnboardingWelcomeStep
					bind:nativeLanguage
					bind:headingEl
					{reduceMotion}
					{finishing}
					onLanguageSelect={() => (languageTouched = true)}
					onNext={next}
					onStartA1={() => void finish(false)}
					onStartPlacement={() => void finish(true)}
				/>
			{:else if step === 'plan'}
				<OnboardingPlanStep
					bind:learningGoal
					bind:targetExamDate
					bind:dailyGoalPreset
					bind:difficultyTier
					bind:headingEl
					onBack={back}
					onNext={next}
				/>
			{:else if step === 'ready'}
				<div class="text-center">
					<div class="flex justify-center {reduceMotion ? '' : 'fp-confetti-lite'}">
						<CharacterCoco size="lg" animate={!reduceMotion} level={1} />
					</div>
					<h1
						bind:this={headingEl}
						tabindex="-1"
						data-testid="onboarding-heading"
						class="fp-display-md mt-3 text-foreground outline-none focus:outline focus:outline-2 focus:outline-offset-4 focus:outline-[var(--fp-ink)]"
					>
						{m.onb_ready_title()}
					</h1>
					<p class="mt-1 text-sm text-muted">{m.onb_ready_desc()}</p>

					<section class="surface-card mt-5 p-4 text-left" aria-labelledby="onb-privacy-heading">
						<h2 id="onb-privacy-heading" class="text-sm font-semibold text-foreground">
							{m.onb_sovereignty_title()}
						</h2>
						<ul class="mt-3 space-y-2.5 text-sm text-foreground">
							<li class="flex items-start gap-2.5">
								<Icon name="lock" size={17} class="mt-0.5 shrink-0 text-muted" />
								<span>{m.onb_sovereignty_1()}</span>
							</li>
							<li class="flex items-start gap-2.5">
								<Icon name="share" size={17} class="mt-0.5 shrink-0 text-muted" />
								<span>{m.onb_sovereignty_2()}</span>
							</li>
							<li class="flex items-start gap-2.5">
								<Icon name="offline" size={17} class="mt-0.5 shrink-0 text-muted" />
								<span>{m.onb_sovereignty_3()}</span>
							</li>
						</ul>
						<!-- eslint-disable svelte/no-navigation-without-resolve -- same-origin static page, opened outside the SPA -->
						<a
							href="/privacy"
							target="_blank"
							rel="noopener noreferrer"
							class="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-primary underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]"
							data-testid="onboarding-privacy-link"
						>
							{m.onb_privacy_link()}
						</a>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					</section>

					<div class="mt-6 flex flex-wrap gap-2">
						<button type="button" class="btn-secondary flex-1" onclick={back}>
							{m.onb_back()}
						</button>
						<button
							type="button"
							class="btn-primary flex-[2] text-base"
							data-testid="onboarding-start"
							disabled={finishing}
							onclick={() => void finish()}
						>
							{m.onb_cta()}
						</button>
					</div>
					<button
						type="button"
						class="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-primary underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]"
						data-testid="onboarding-placement"
						disabled={finishing}
						onclick={() => void finish(true)}
					>
						{m.onb_placement_cta()}
					</button>
				</div>
			{/if}

			{#if saveError}
				<InfoBanner variant="error" role="alert" class="mt-4 text-left">
					{m.save_failed_banner()}
				</InfoBanner>
			{/if}
		</div>
	{/key}

	<InfoBanner variant="note" role="note" class="mx-auto mt-5 max-w-xl text-center">
		{m.onb_beta()}
	</InfoBanner>
</main>

<style>
	@media (orientation: landscape) and (max-height: 500px) {
		.fp-onb-shell {
			justify-content: flex-start;
		}
	}
</style>
