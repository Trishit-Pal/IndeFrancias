<script lang="ts">
	import type { Exercise } from '$lib/content/schema';
	import { gradeExercise, type ExerciseResponse } from '$lib/lesson/engine';
	import { answerInputClass } from './inputClass';
	import type { Lexicon } from '$lib/content/lexicon';
	import GlossText from '$lib/components/GlossText.svelte';
	import FrenchAccentBar from '$lib/components/FrenchAccentBar.svelte';
	import * as m from '$lib/paraglide/messages';

	let {
		exercise,
		response = $bindable(),
		submitted,
		lexicon
	}: {
		exercise: Extract<Exercise, { type: 'translation' }>;
		response: ExerciseResponse | null;
		submitted: boolean;
		lexicon: Lexicon;
	} = $props();

	const value = $derived(response?.type === 'translation' ? response.text : '');
	const isCorrect = $derived(submitted && response ? gradeExercise(exercise, response) : false);
	const directionLabel = $derived(
		exercise.direction === 'fr-en' ? m.translation_to_en() : m.translation_to_fr()
	);
	const promptIsFrench = $derived(exercise.direction === 'fr-en');
	let inputEl = $state<HTMLInputElement | null>(null);

	function setText(text: string) {
		response = text.trim() ? { type: 'translation', text } : null;
	}

	function onInput(event: Event) {
		setText((event.currentTarget as HTMLInputElement).value);
	}
</script>

<div class="space-y-3">
	<p class="text-sm font-semibold tracking-wide text-muted uppercase">{directionLabel}</p>
	<p class="text-xl text-foreground">
		<GlossText
			text={exercise.prompt}
			{lexicon}
			frenchOnly={promptIsFrench}
			forceGlossWords={exercise.promptGlosses ?? []}
		/>
	</p>
	<input
		bind:this={inputEl}
		type="text"
		class={answerInputClass(submitted, isCorrect)}
		{value}
		disabled={submitted}
		aria-label={m.translation_input_label()}
		data-testid="text-answer"
		autocomplete="off"
		autocapitalize="off"
		spellcheck="false"
		enterkeyhint="done"
		oninput={onInput}
	/>
	{#if !submitted && exercise.direction === 'en-fr'}
		<FrenchAccentBar input={inputEl} {value} disabled={submitted} onValue={setText} />
	{/if}
	{#if submitted && !isCorrect}
		<p class="text-sm">
			{m.translation_suggested()} <span class="text-sage-text">{exercise.answer}</span>
		</p>
	{/if}
</div>
