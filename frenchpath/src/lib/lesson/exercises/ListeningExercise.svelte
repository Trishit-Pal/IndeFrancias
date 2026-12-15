<script lang="ts">
	import type { Exercise } from '$lib/content/schema';
	import { gradeExercise, type ExerciseResponse } from '$lib/lesson/engine';
	import { speakFrench, stopSpeaking, ttsAvailable } from '$lib/audio/tts';
	import { answerInputClass } from './inputClass';
	import type { Lexicon } from '$lib/content/lexicon';
	import GlossText from '$lib/components/GlossText.svelte';
	import FrenchAccentBar from '$lib/components/FrenchAccentBar.svelte';
	import ShadowingPlayer from '$lib/lesson/ShadowingPlayer.svelte';
	import IconButton from '$lib/components/IconButton.svelte';
	import * as m from '$lib/paraglide/messages';
	import Icon from '$lib/components/Icon.svelte';

	let {
		exercise,
		response = $bindable(),
		submitted,
		lexicon
	}: {
		exercise: Extract<Exercise, { type: 'listening' }>;
		response: ExerciseResponse | null;
		submitted: boolean;
		lexicon: Lexicon;
	} = $props();

	const value = $derived(response?.type === 'listening' ? response.text : '');
	const isCorrect = $derived(submitted && response ? gradeExercise(exercise, response) : false);
	let playing = $state(false);
	let showShadow = $state(false);
	let inputEl = $state<HTMLInputElement | null>(null);

	$effect(() => () => stopSpeaking());

	function setText(text: string) {
		response = text.trim() ? { type: 'listening', text } : null;
	}

	function onInput(event: Event) {
		setText((event.currentTarget as HTMLInputElement).value);
	}

	function playPassage() {
		playing = true;
		speakFrench(exercise.audioText, { onEnd: () => (playing = false) });
	}
</script>

<div class="space-y-3">
	<p class="text-lg font-semibold text-foreground">{m.listening_prompt()}</p>
	{#if ttsAvailable()}
		<div class="flex flex-wrap items-center gap-3">
			<button
				type="button"
				class="btn-secondary inline-flex items-center gap-2 {playing ? 'fp-tts-pulse' : ''}"
				onclick={playPassage}
			>
				<Icon name="speaker" size={16} />
				{m.audio_play_passage()}
			</button>
			<IconButton
				icon="mic"
				label={m.shadow_practice()}
				pressed={showShadow}
				testid="shadow-toggle"
				onclick={() => (showShadow = !showShadow)}
			/>
		</div>
		{#if showShadow}
			<ShadowingPlayer audioText={exercise.audioText} />
		{/if}
	{/if}
	{#if exercise.passage}
		<details class="text-sm text-muted">
			<summary class="flex min-h-11 cursor-pointer items-center font-medium text-foreground">
				{m.listening_show_transcript()}
			</summary>
			<p class="mt-2 text-foreground">
				<GlossText text={exercise.passage} {lexicon} />
			</p>
		</details>
	{/if}
	<input
		bind:this={inputEl}
		type="text"
		class={answerInputClass(submitted, isCorrect)}
		{value}
		disabled={submitted}
		aria-label={m.listening_input_label()}
		data-testid="text-answer"
		autocomplete="off"
		autocapitalize="off"
		spellcheck="false"
		enterkeyhint="done"
		oninput={onInput}
	/>
	{#if !submitted}
		<FrenchAccentBar input={inputEl} {value} disabled={submitted} onValue={setText} />
	{/if}
	{#if submitted && !isCorrect}
		<p class="text-sm">
			{m.cloze_correct_answer()} <span class="text-sage-text">{exercise.answer}</span>
		</p>
	{/if}
</div>
