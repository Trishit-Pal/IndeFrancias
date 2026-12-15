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
		exercise: Extract<Exercise, { type: 'conjugation' }>;
		response: ExerciseResponse | null;
		submitted: boolean;
		lexicon: Lexicon;
	} = $props();

	const value = $derived(response?.type === 'conjugation' ? response.text : '');
	const isCorrect = $derived(submitted && response ? gradeExercise(exercise, response) : false);
	const promptText = $derived(exercise.prompt ?? m.conjugation_prompt({ verb: exercise.verb }));
	let inputEl = $state<HTMLInputElement | null>(null);

	function setText(text: string) {
		response = text.trim() ? { type: 'conjugation', text } : null;
	}

	function onInput(event: Event) {
		setText((event.currentTarget as HTMLInputElement).value);
	}
</script>

<div class="space-y-3">
	<p class="text-lg font-semibold text-foreground">
		<GlossText text={promptText} {lexicon} />
	</p>
	<p class="text-xl text-foreground">
		<span class="text-muted"><GlossText text={exercise.pronoun} {lexicon} /></span>
		<input
			bind:this={inputEl}
			type="text"
			class="ml-2 inline-block w-40 {answerInputClass(submitted, isCorrect)}"
			{value}
			disabled={submitted}
			aria-label={m.conjugation_input_label({ verb: exercise.verb })}
			data-testid="text-answer"
			autocomplete="off"
			autocapitalize="off"
			spellcheck="false"
			enterkeyhint="done"
			oninput={onInput}
		/>
	</p>
	{#if !submitted}
		<FrenchAccentBar input={inputEl} {value} disabled={submitted} onValue={setText} />
	{/if}
	{#if submitted && !isCorrect}
		<p class="text-sm">
			{m.conjugation_correct()} <span class="text-sage-text">{exercise.answer}</span>
		</p>
	{/if}
</div>
