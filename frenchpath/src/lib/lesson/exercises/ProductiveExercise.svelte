<script lang="ts">
	import type { Exercise } from '$lib/content/schema';
	import type { ExerciseResponse } from '$lib/lesson/engine';
	import type { Lexicon } from '$lib/content/lexicon';
	import GlossText from '$lib/components/GlossText.svelte';
	import * as m from '$lib/paraglide/messages';

	let {
		exercise,
		response = $bindable(null),
		submitted,
		lexicon
	}: {
		exercise: Extract<Exercise, { type: 'productive' }>;
		response: ExerciseResponse | null;
		submitted: boolean;
		lexicon: Lexicon;
	} = $props();

	let checked = $state<boolean[]>([]);
	let lastExerciseId = '';

	$effect(() => {
		if (lastExerciseId !== exercise.id || checked.length !== exercise.rubric.length) {
			lastExerciseId = exercise.id;
			checked = exercise.rubric.map(() => false);
		}
	});

	function syncResponse(next: boolean[]) {
		const count = next.filter(Boolean).length;
		response = count >= exercise.minChecks ? { type: 'productive', checked: next } : null;
	}

	function toggle(i: number) {
		if (submitted) return;
		const next = checked.map((v, idx) => (idx === i ? !v : v));
		checked = next;
		syncResponse(next);
	}
</script>

<div class="space-y-4">
	<p class="text-lg font-semibold text-foreground">
		<GlossText text={exercise.prompt} {lexicon} />
	</p>
	<textarea
		class="fp-productive-input field-input min-h-32"
		placeholder={m.productive_placeholder()}
		disabled={submitted}
		aria-label={m.productive_response_label()}></textarea>
	<p class="text-sm font-medium text-muted">{m.productive_rubric_legend()}</p>
	<ul class="space-y-2">
		{#each exercise.rubric as item, i (i)}
			<li>
				<label
					class="flex min-h-11 cursor-pointer items-start gap-2 rounded-[12px] border border-border p-3"
				>
					<input
						type="checkbox"
						class="mt-1 h-5 w-5 accent-primary"
						data-testid="productive-rubric-check"
						checked={checked[i]}
						disabled={submitted}
						onchange={() => toggle(i)}
					/>
					<span class="text-sm text-foreground">{item}</span>
				</label>
			</li>
		{/each}
	</ul>
	{#if submitted}
		<details class="text-sm" data-testid="productive-model-details">
			<summary class="flex min-h-11 cursor-pointer items-center font-medium text-primary">
				{m.productive_model_answer()}
			</summary>
			<p class="mt-2 text-foreground">
				<GlossText text={exercise.modelAnswer} {lexicon} />
			</p>
		</details>
	{/if}
</div>

<style>
	@media (orientation: landscape) and (max-height: 500px) {
		.fp-productive-input {
			min-height: 5rem;
		}
	}
</style>
