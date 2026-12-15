<script lang="ts">
	import { tick, untrack } from 'svelte';
	import Icon from '$lib/components/Icon.svelte';
	import * as m from '$lib/paraglide/messages';
	import {
		NATIVE_LANGUAGES,
		uiLanguageLabel,
		type NativeLanguage,
		type LearningGoal,
		type DailyGoalPreset,
		xpFromPreset,
		NATIVE_TO_UI
	} from '$lib/profile/types';
	import { goalLabel } from '$lib/profile/goalCopy';
	import type { Settings, DifficultyTier } from '$lib/db/schema';
	import { getLocale, setLocale } from '$lib/paraglide/runtime';
	import { defaultNativeLanguage } from '$lib/i18n/languages';
	import CharacterMira from './CharacterMira.svelte';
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

	const tiers: { value: DifficultyTier; label: () => string; desc: () => string }[] = [
		{ value: 'easy', label: m.onb_difficulty_easy_label, desc: m.onb_difficulty_easy_desc },
		{
			value: 'regular',
			label: m.onb_difficulty_regular_label,
			desc: m.onb_difficulty_regular_desc
		},
		{ value: 'hard', label: m.onb_difficulty_hard_label, desc: m.onb_difficulty_hard_desc }
	];

	const activeTier = $derived(tiers.find((t) => t.value === difficultyTier) ?? tiers[1]!);
	const stepIndex = $derived(STEPS.indexOf(step));

	const highlights = [
		{ icon: 'bridge', text: m.onb_p1 },
		{ icon: 'offline', text: m.onb_p2 },
		{ icon: 'cards', text: m.onb_p3 }
	] as const;

	const goals: LearningGoal[] = ['general', 'travel', 'delf_a2', 'work', 'heritage', 'delf_b2'];

	const presets: { value: DailyGoalPreset; label: () => string; xp: number }[] = [
		{ value: 'casual', label: m.onb_preset_casual, xp: 20 },
		{ value: 'regular', label: m.onb_preset_regular, xp: 50 },
		{ value: 'intense', label: m.onb_preset_intense, xp: 100 }
	];

	function next() {
		const i = STEPS.indexOf(step);
		if (i < STEPS.length - 1) {
			step = STEPS[i + 1]!;
			void focusStepHeading();
		}
	}

	function back() {
		const i = STEPS.indexOf(step);
		if (i > 0) {
			step = STEPS[i - 1]!;
			void focusStepHeading();
		}
	}

	async function finish(redirectToPlacement = false) {
		if (finishing) return;
		finishing = true;
		saveError = false;
		// Keep the active UI locale unless the learner explicitly picked a language in Step 1.
		// This prevents "Skip — use defaults" on an English browser from switching to Hindi UI.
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
				<div class="text-center">
					<div class="flex justify-center">
						<CharacterMira size="lg" animate={!reduceMotion} />
					</div>
					<h1
						bind:this={headingEl}
						tabindex="-1"
						data-testid="onboarding-heading"
						class="fp-display-lg mt-3 text-foreground outline-none focus:outline focus:outline-2 focus:outline-offset-4 focus:outline-[var(--fp-ink)]"
					>
						{m.onb_title()}
					</h1>
					<p class="mt-1.5 text-sm text-muted md:text-base">{m.onb_subtitle()}</p>

					<ul class="surface-card mt-5 divide-y divide-border text-left">
						{#each highlights as point, i (point.icon)}
							<li
								class="fp-stagger-item flex items-center gap-3 px-4 py-2.5"
								style="--fp-stagger: {i}"
							>
								<span class="shrink-0 text-primary"><Icon name={point.icon} size={20} /></span>
								<span class="text-sm text-foreground">{point.text()}</span>
							</li>
						{/each}
					</ul>

					<section class="mt-5 text-left" aria-labelledby="onb-lang-heading">
						<h2 id="onb-lang-heading" class="text-sm font-semibold text-foreground">
							{m.onb_native_title()}
						</h2>
						<p class="mt-0.5 text-xs text-muted">{m.onb_native_desc()}</p>
						<div
							class="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3"
							role="radiogroup"
							aria-labelledby="onb-lang-heading"
						>
							{#each NATIVE_LANGUAGES as lang (lang)}
								<label
									data-testid="native-lang-{lang}"
									class="surface-card fp-pressable fp-focus-within flex min-h-11 min-w-0 cursor-pointer items-center px-3 py-2 text-left text-sm {nativeLanguage ===
									lang
										? 'option-selected'
										: 'hover:border-primary/50'}"
								>
									<input
										type="radio"
										name="native-language"
										value={lang}
										bind:group={nativeLanguage}
										onchange={() => (languageTouched = true)}
										class="sr-only"
									/>
									<!-- The native language also picks the UI locale (NATIVE_TO_UI), so flag beta locales. -->
									<span class="min-w-0 font-semibold break-words text-foreground">
										{uiLanguageLabel(lang)}
									</span>
								</label>
							{/each}
						</div>
					</section>

					<button
						type="button"
						class="btn-primary mt-6 w-full text-base"
						data-testid="onboarding-next"
						onclick={next}
					>
						{m.onb_next()}
					</button>
					<button
						type="button"
						class="btn-secondary mt-2 w-full text-sm"
						data-testid="onboarding-skip"
						disabled={finishing}
						onclick={() => void finish()}
					>
						{m.onb_skip_defaults()}
					</button>
				</div>
			{:else if step === 'plan'}
				<h1
					bind:this={headingEl}
					tabindex="-1"
					data-testid="onboarding-heading"
					class="fp-display-md text-foreground outline-none focus:outline focus:outline-2 focus:outline-offset-4 focus:outline-[var(--fp-ink)]"
				>
					{m.onb_goal_title()}
				</h1>
				<p class="mt-1 text-sm text-muted">{m.onb_goal_desc()}</p>

				<div
					class="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2"
					role="radiogroup"
					aria-label={m.onb_goal_title()}
				>
					{#each goals as goal (goal)}
						<label
							data-testid="goal-{goal}"
							class="surface-card fp-pressable fp-focus-within flex min-h-11 cursor-pointer items-center px-3.5 py-2.5 text-left text-sm {learningGoal ===
							goal
								? 'option-selected'
								: 'hover:border-primary/50'}"
						>
							<input
								type="radio"
								name="learning-goal"
								value={goal}
								bind:group={learningGoal}
								class="sr-only"
							/>
							<span class="font-semibold text-foreground">{goalLabel(goal)}</span>
						</label>
					{/each}
				</div>

				{#if learningGoal === 'delf_a2' || learningGoal === 'delf_b2'}
					<label class="mt-3 block text-sm text-muted" for="exam-date">
						{m.onb_exam_date_label()}
					</label>
					<input
						id="exam-date"
						type="date"
						class="field-input mt-1"
						bind:value={targetExamDate}
						data-testid="exam-date"
					/>
				{/if}

				<section class="mt-5" aria-labelledby="onb-rhythm-heading">
					<h2 id="onb-rhythm-heading" class="text-sm font-semibold text-foreground">
						{m.onb_rhythm_title()}
					</h2>
					<p class="mt-0.5 text-xs text-muted">{m.onb_rhythm_desc()}</p>
					<div
						class="mt-2.5 grid grid-cols-1 gap-2 min-[360px]:grid-cols-3"
						role="radiogroup"
						aria-labelledby="onb-rhythm-heading"
					>
						{#each presets as preset (preset.value)}
							<label
								data-testid="preset-{preset.value}"
								class="surface-card fp-pressable fp-focus-within flex min-h-11 min-w-0 cursor-pointer flex-col justify-center px-2.5 py-2.5 text-center {dailyGoalPreset ===
								preset.value
									? 'option-selected'
									: 'hover:border-primary/50'}"
							>
								<input
									type="radio"
									name="daily-preset"
									value={preset.value}
									bind:group={dailyGoalPreset}
									class="sr-only"
								/>
								<span class="text-sm font-semibold break-words text-foreground">
									{preset.label()}
								</span>
								<span class="fp-figure mt-0.5 text-xs text-muted">
									{preset.xp}
									{m.common_xp_per_day()}
								</span>
							</label>
						{/each}
					</div>
				</section>

				<section class="mt-5" aria-labelledby="onb-tier-heading">
					<h2 id="onb-tier-heading" class="text-sm font-semibold text-foreground">
						{m.onb_difficulty_title()}
					</h2>
					<div
						class="mt-2 grid grid-cols-1 gap-2 min-[360px]:grid-cols-3"
						role="radiogroup"
						aria-labelledby="onb-tier-heading"
					>
						{#each tiers as t (t.value)}
							<label
								data-testid="tier-{t.value}"
								class="surface-card fp-pressable fp-focus-within flex min-h-11 min-w-0 cursor-pointer items-center justify-center px-2.5 py-2 text-center text-sm font-semibold break-words {difficultyTier ===
								t.value
									? 'option-selected'
									: 'hover:border-primary/50'}"
							>
								<input
									type="radio"
									name="difficulty-tier"
									value={t.value}
									bind:group={difficultyTier}
									class="sr-only"
								/>
								<span>{t.label()}</span>
							</label>
						{/each}
					</div>
					<p class="mt-1.5 text-xs text-muted" aria-live="polite">{activeTier.desc()}</p>
				</section>

				<div class="mt-6 flex flex-wrap gap-2">
					<button type="button" class="btn-secondary flex-1" onclick={back}>{m.onb_back()}</button>
					<button
						type="button"
						class="btn-primary flex-1"
						data-testid="onboarding-next"
						onclick={next}
					>
						{m.onb_next()}
					</button>
				</div>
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
						<!-- New tab so the setup tour keeps its place. -->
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

					{#if saveError}
						<InfoBanner variant="error" role="alert" class="mt-4 text-left">
							{m.save_failed_banner()}
						</InfoBanner>
					{/if}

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
