<script lang="ts">
	import type { Exercise } from '$lib/content/schema';
	import { gradeExercise, type ExerciseResponse } from '$lib/lesson/engine';
	import type { Lexicon } from '$lib/content/lexicon';
	import GlossText from '$lib/components/GlossText.svelte';
	import FrenchAccentBar from '$lib/components/FrenchAccentBar.svelte';
	import { answerInputClass } from '$lib/lesson/exercises/inputClass';
	import * as m from '$lib/paraglide/messages';

	const CLOZE_BASE =
		'inline-block min-h-11 w-[min(12rem,100%)] max-w-full rounded-[12px] border-2 bg-input px-3 py-2 text-center text-base text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]';

	let {
		exercise,
		response = $bindable(),
		submitted,
		lexicon
	}: {
		exercise: Extract<Exercise, { type: 'cloze' }>;
		response: ExerciseResponse | null;
		submitted: boolean;
		lexicon: Lexicon;
	} = $props();

	const parts = $derived(exercise.text.split('{{}}'));
	const value = $derived(response?.type === 'cloze' ? response.text : '');
	const isCorrect = $derived(submitted && response ? gradeExercise(exercise, response) : false);

	let inputEl = $state<HTMLInputElement | null>(null);

	function setText(text: string) {
		response = text.trim() ? { type: 'cloze', text } : null;
	}

	function onInput(event: Event) {
		setText((event.currentTarget as HTMLInputElement).value);
	}
</script>

<div class="space-y-3 text-lg leading-relaxed text-foreground">
	{#if exercise.hint}
		<p class="text-sm text-muted">{m.cloze_hint({ hint: exercise.hint })}</p>
	{/if}
	<p>
		<GlossText text={parts[0] ?? ''} {lexicon} />
		<input
			bind:this={inputEl}
			type="text"
			class={answerInputClass(submitted, isCorrect, CLOZE_BASE)}
			{value}
			disabled={submitted}
			aria-label={m.cloze_fill_blank()}
			data-testid="cloze-input"
			autocomplete="off"
			autocapitalize="off"
			spellcheck="false"
			enterkeyhint="done"
			oninput={onInput}
		/>
		{#if parts[1]}
			<GlossText text={parts[1]} {lexicon} />
		{/if}
	</p>
	{#if !submitted}
		<FrenchAccentBar input={inputEl} {value} disabled={submitted} onValue={setText} />
	{/if}
	{#if submitted && !isCorrect}
		<p class="text-sm font-medium text-foreground">
			{m.cloze_correct_answer()}
			<span class="text-sage-text">{exercise.answer}</span>
		</p>
	{/if}
</div>
