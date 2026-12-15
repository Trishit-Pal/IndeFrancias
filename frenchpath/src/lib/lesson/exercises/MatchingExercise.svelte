<script lang="ts">
	import * as m from '$lib/paraglide/messages';
	import type { Exercise } from '$lib/content/schema';
	import type { ExerciseResponse } from '$lib/lesson/engine';
	import type { Lexicon } from '$lib/content/lexicon';
	import GlossText from '$lib/components/GlossText.svelte';
	import { shuffle } from '$lib/utils/seededShuffle';

	let {
		exercise,
		response = $bindable(),
		submitted,
		lexicon
	}: {
		exercise: Extract<Exercise, { type: 'matching' }>;
		response: ExerciseResponse | null;
		submitted: boolean;
		lexicon: Lexicon;
	} = $props();

	const rights = $derived(
		shuffle(
			exercise.pairs.map((p) => p.right),
			exercise.id
		)
	);
	let choices = $state<Record<string, string>>({});

	function update() {
		const pairs = exercise.pairs.map((p) => ({ left: p.left, right: choices[p.left] ?? '' }));
		const allChosen = pairs.every((p) => p.right !== '');
		response = allChosen ? { type: 'matching', pairs } : null;
	}

	function rowCorrect(left: string): boolean {
		return choices[left] === exercise.pairs.find((p) => p.left === left)?.right;
	}

	function selectClass(left: string): string {
		const base = 'field-input min-w-0 max-w-full flex-1 py-2';
		if (submitted && rowCorrect(left)) return `${base} option-correct`;
		if (submitted) return `${base} option-incorrect`;
		return base;
	}
</script>

<div class="space-y-3">
	{#if exercise.prompt}
		<p class="text-lg font-semibold text-foreground">
			<GlossText text={exercise.prompt} {lexicon} frenchOnly={false} />
		</p>
	{/if}
	<ul class="space-y-2">
		{#each exercise.pairs as pair (pair.left)}
			<li class="flex flex-col items-stretch gap-1.5 sm:flex-row sm:items-center sm:gap-3">
				<span class="min-w-0 font-medium break-words text-foreground sm:w-32 sm:shrink-0">
					<GlossText text={pair.left} {lexicon} />
				</span>
				<select
					class={selectClass(pair.left)}
					bind:value={choices[pair.left]}
					onchange={update}
					disabled={submitted}
					aria-label={m.matching_select_label({ item: pair.left })}
					data-testid="matching-select"
				>
					<option value="">{m.matching_choose()}</option>
					{#each rights as r (r)}
						<option value={r}>{r}</option>
					{/each}
				</select>
			</li>
		{/each}
	</ul>
</div>
