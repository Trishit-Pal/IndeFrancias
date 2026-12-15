<script lang="ts">
	import type { Exercise } from '$lib/content/schema';
	import type { ExerciseResponse } from '$lib/lesson/engine';
	import type { Lexicon } from '$lib/content/lexicon';
	import GlossText from '$lib/components/GlossText.svelte';
	import { digitKey } from '$lib/utils/digitKey';
	import * as m from '$lib/paraglide/messages';

	type Gender = 'masculine' | 'feminine';

	let {
		exercise,
		response = $bindable(),
		submitted,
		lexicon
	}: {
		exercise: Extract<Exercise, { type: 'gender' }>;
		response: ExerciseResponse | null;
		submitted: boolean;
		lexicon: Lexicon;
	} = $props();

	const choice = $derived(response?.type === 'gender' ? response.choice : null);
	const options = $derived<{ value: Gender; label: string }[]>(
		exercise.articleStyle === 'definite'
			? [
					{ value: 'masculine', label: 'le' },
					{ value: 'feminine', label: 'la' }
				]
			: [
					{ value: 'masculine', label: 'un' },
					{ value: 'feminine', label: 'une' }
				]
	);

	function pick(value: Gender) {
		if (submitted) return;
		response = { type: 'gender', choice: value };
	}

	function onKeydown(event: KeyboardEvent) {
		if (submitted) return;
		const key = digitKey(event);
		if (key === null) return;
		const opt = options[key - 1];
		if (!opt) return;
		event.preventDefault();
		pick(opt.value);
	}

	function optionClass(value: Gender): string {
		const base =
			'min-h-11 min-w-0 rounded-[12px] border px-4 py-3 text-lg font-medium break-words transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]';
		if (submitted && value === exercise.answer) return `${base} option-correct`;
		if (submitted && value === choice) return `${base} option-incorrect`;
		if (value === choice) return `${base} option-selected`;
		return `${base} option-default`;
	}
</script>

<svelte:window onkeydown={onKeydown} />

<fieldset class="space-y-3" disabled={submitted}>
	<legend class="mb-1 text-lg font-semibold text-foreground">
		{m.gender_prompt()}: « <GlossText text={exercise.noun} {lexicon} class="inline" /> »
	</legend>
	<div class="grid grid-cols-1 gap-3 min-[340px]:grid-cols-2">
		{#each options as opt, idx (opt.value)}
			<button
				type="button"
				class={optionClass(opt.value)}
				aria-pressed={choice === opt.value}
				aria-keyshortcuts={String(idx + 1)}
				data-testid="gender-option"
				onclick={() => pick(opt.value)}
			>
				<kbd class="fp-key-hint" aria-hidden="true">{idx + 1}</kbd>{`${opt.label} ${exercise.noun}`}
			</button>
		{/each}
	</div>
</fieldset>
