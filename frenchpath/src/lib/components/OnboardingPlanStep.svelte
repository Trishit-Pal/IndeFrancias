<script lang="ts">
	import type { DailyGoalPreset, LearningGoal } from '$lib/profile/types';
	import type { DifficultyTier } from '$lib/db/schema';
	import { goalLabel } from '$lib/profile/goalCopy';
	import * as m from '$lib/paraglide/messages';

	let {
		learningGoal = $bindable(),
		targetExamDate = $bindable(),
		dailyGoalPreset = $bindable(),
		difficultyTier = $bindable(),
		headingEl = $bindable(null),
		onBack,
		onNext
	}: {
		learningGoal: LearningGoal;
		targetExamDate: string;
		dailyGoalPreset: DailyGoalPreset;
		difficultyTier: DifficultyTier;
		headingEl?: HTMLElement | null;
		onBack: () => void;
		onNext: () => void;
	} = $props();

	const goals: LearningGoal[] = ['general', 'travel', 'delf_a2', 'work', 'heritage', 'delf_b2'];

	const presets: { value: DailyGoalPreset; label: () => string; xp: number }[] = [
		{ value: 'casual', label: m.onb_preset_casual, xp: 20 },
		{ value: 'regular', label: m.onb_preset_regular, xp: 50 },
		{ value: 'intense', label: m.onb_preset_intense, xp: 100 }
	];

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
</script>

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
	<button type="button" class="btn-secondary flex-1" onclick={onBack}>{m.onb_back()}</button>
	<button type="button" class="btn-primary flex-1" data-testid="onboarding-next" onclick={onNext}>
		{m.onb_next()}
	</button>
</div>
