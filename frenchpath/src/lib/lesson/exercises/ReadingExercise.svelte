<script lang="ts">
	import type { Exercise } from '$lib/content/schema';
	import type { ExerciseResponse } from '$lib/lesson/engine';
	import type { Lexicon } from '$lib/content/lexicon';
	import GlossText from '$lib/components/GlossText.svelte';
	import { shuffledIndices } from '$lib/utils/seededShuffle';

	let {
		exercise,
		response = $bindable(),
		submitted,
		lexicon
	}: {
		exercise: Extract<Exercise, { type: 'reading' }>;
		response: ExerciseResponse | null;
		submitted: boolean;
		lexicon: Lexicon;
	} = $props();

	// Track per-question picks locally so answering question 1 isn't wiped while
	// `response` remains null until every question in the passage is answered.
	let draft = $state<{ id: string; indices: number[] }>({ id: '', indices: [] });
	const selected = $derived(
		draft.id === exercise.id
			? draft.indices
			: response?.type === 'reading'
				? response.selectedIndices
				: []
	);

	// One shuffled display order per question (see McqExercise); every index
	// used for selection and grading is still the authored index.
	const orderNonce = Math.random().toString(36).slice(2);
	const orders = $derived(
		exercise.questions.map((q, qi) =>
			shuffledIndices(q.options.length, `${orderNonce}:${exercise.id}:${qi}`)
		)
	);

	function choose(qIndex: number, optionIndex: number) {
		if (submitted) return;
		const next = [...selected];
		while (next.length <= qIndex) next.push(-1);
		next[qIndex] = optionIndex;
		draft = { id: exercise.id, indices: next };
		const complete = exercise.questions.every((_, i) => (next[i] ?? -1) >= 0);
		response = complete ? { type: 'reading', selectedIndices: next } : null;
	}

	function optionClass(qIndex: number, optionIndex: number): string {
		const base =
			'min-h-11 w-full rounded-xl border px-4 py-3 text-left text-base transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fp-ink)]';
		const q = exercise.questions[qIndex]!;
		if (submitted && optionIndex === q.answerIndex) return `${base} option-correct`;
		if (submitted && selected[qIndex] === optionIndex && optionIndex !== q.answerIndex)
			return `${base} option-incorrect`;
		if (selected[qIndex] === optionIndex) return `${base} option-selected`;
		return `${base} option-default`;
	}
</script>

<article class="fp-reading-split space-y-4">
	<div class="fp-reading-passage surface-card p-4 text-base leading-relaxed text-foreground">
		<GlossText text={exercise.passage} {lexicon} />
	</div>
	<div class="min-w-0 space-y-4">
		{#each exercise.questions as q, qi (qi)}
			<fieldset class="space-y-2" disabled={submitted} data-testid="reading-question">
				<legend class="mb-2 font-semibold text-balance text-foreground">
					<GlossText text={q.prompt} {lexicon} frenchOnly={false} />
				</legend>
				{#each orders[qi] ?? [] as oi (oi)}
					<button
						type="button"
						class={optionClass(qi, oi)}
						aria-pressed={selected[qi] === oi}
						data-testid="reading-option"
						data-option-index={oi}
						onclick={() => choose(qi, oi)}
					>
						{q.options[oi]}
					</button>
				{/each}
			</fieldset>
		{/each}
	</div>
</article>

<style>
	@media (min-width: 1024px) and (min-height: 501px),
		(orientation: landscape) and (min-width: 640px) and (max-height: 500px) {
		.fp-reading-split {
			display: grid;
			grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
			align-items: start;
			gap: 1.5rem;
		}
		.fp-reading-split > :global(* + *) {
			margin-top: 0;
		}
		.fp-reading-passage {
			position: sticky;
			top: calc(var(--fp-header-h) + 1rem);
			max-height: calc(100dvh - var(--fp-header-h) - 6rem);
			overflow-y: auto;
			overscroll-behavior: contain;
		}
	}
</style>
