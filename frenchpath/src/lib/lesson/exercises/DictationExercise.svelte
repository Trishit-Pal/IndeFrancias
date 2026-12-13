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
		exercise: Extract<Exercise, { type: 'dictation' }>;
		response: ExerciseResponse | null;
		submitted: boolean;
		lexicon: Lexicon;
	} = $props();

	const value = $derived(response?.type === 'dictation' ? response.text : '');
	const isCorrect = $derived(submitted && response ? gradeExercise(exercise, response) : false);
	const canSpeak = ttsAvailable();
	let playing = $state(false);
	let showShadow = $state(false);
	let inputEl = $state<HTMLInputElement | null>(null);

	$effect(() => () => stopSpeaking());

	function setText(text: string) {
		response = text.trim() ? { type: 'dictation', text } : null;
	}

	function onInput(event: Event) {
		setText((event.currentTarget as HTMLInputElement).value);
	}

	function play() {
		playing = true;
		speakFrench(exercise.audioText, { onEnd: () => (playing = false) });
	}
</script>

<div class="space-y-3">
	<p class="text-lg font-semibold text-foreground">{m.dictation_prompt()}</p>
	{#if canSpeak}
		<div class="flex items-center gap-3">
			<button
				type="button"
				class="inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-4 py-2 hover:border-primary {playing
					? 'fp-tts-pulse'
					: ''}"
				onclick={play}
				data-testid="dictation-play"
			>
				<Icon name="speaker" size={16} />
				{m.audio_play()}
			</button>
			<div
				class="fp-dictation-wave flex h-8 items-end gap-0.5 {playing
					? 'fp-dictation-wave--active'
					: ''}"
				aria-hidden="true"
			>
				{#each [0.4, 0.7, 1, 0.6, 0.85] as h, i (i)}
					<span class="fp-dictation-bar" style="--fp-bar: {h}"></span>
				{/each}
			</div>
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
	{:else}
		<p class="rounded-lg bg-subtle px-3 py-2 text-foreground">
			<GlossText text={exercise.audioText} {lexicon} />
		</p>
	{/if}
	{#if exercise.hint}<p class="text-sm text-muted">{m.cloze_hint({ hint: exercise.hint })}</p>{/if}
	<input
		bind:this={inputEl}
		type="text"
		class={answerInputClass(submitted, isCorrect)}
		{value}
		disabled={submitted}
		aria-label={m.dictation_fill_blank()}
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
			{m.cloze_correct_answer()}
			<span class="text-sage-text">{exercise.answer}</span>
		</p>
	{/if}
</div>
