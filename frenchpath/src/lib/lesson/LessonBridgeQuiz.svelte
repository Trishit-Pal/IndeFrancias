<script lang="ts">
	import { shuffledIndices } from '$lib/utils/seededShuffle';
	import { digitKey } from '$lib/utils/digitKey';
	import * as m from '$lib/paraglide/messages';

	interface BridgeQuiz {
		prompt: string;
		options: string[];
		answerIndex: number;
	}

	let {
		unitId,
		quiz,
		onContinue
	}: {
		unitId: string;
		quiz: BridgeQuiz;
		onContinue: () => void;
	} = $props();

	const orderNonce = Math.random().toString(36).slice(2);
	const optionOrder = $derived(shuffledIndices(quiz.options.length, `${orderNonce}:${unitId}`));
	const compactGrid = $derived(
		optionOrder.length >= 4 && optionOrder.every((i) => (quiz.options[i]?.length ?? 0) <= 48)
	);

	let selectedIndex = $state<number | null>(null);
	let submitted = $state(false);
	const isCorrect = $derived(selectedIndex === quiz.answerIndex);

	function pick(index: number) {
		selectedIndex = index;
		submitted = true;
	}

	function onKeydown(event: KeyboardEvent) {
		const key = digitKey(event);
		if (key === null) return;
		const target = optionOrder[key - 1];
		if (target === undefined) return;
		event.preventDefault();
		pick(target);
	}
</script>

<svelte:window onkeydown={onKeydown} />

<h1 class="fp-display-md mt-4 text-foreground">{m.lesson_quick_check()}</h1>
<p class="mt-2 text-muted">{quiz.prompt}</p>
<ul class="fp-bridge-grid mt-4" class:fp-bridge-grid--compact={compactGrid}>
	{#each optionOrder as i, pos (i)}
		<li class="min-w-0">
			<button
				type="button"
				class="surface-card fp-pressable min-h-11 w-full p-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)] {submitted &&
				selectedIndex === i
					? i === quiz.answerIndex
						? 'option-correct'
						: 'option-incorrect'
					: selectedIndex === i
						? 'ring-2 ring-primary'
						: ''}"
				aria-keyshortcuts={String(pos + 1)}
				data-testid="bridge-quiz-option"
				data-option-index={i}
				onclick={() => pick(i)}
			>
				<kbd class="fp-key-hint" aria-hidden="true">{pos + 1}</kbd>{quiz.options[i]}
			</button>
		</li>
	{/each}
</ul>
{#if submitted && !isCorrect}
	<p class="mt-3 text-sm text-error" role="alert">{m.lesson_try_again()}</p>
{/if}
<div class="fp-study-actions">
	<button
		type="button"
		class="btn-primary w-full"
		disabled={!isCorrect}
		data-testid="bridge-quiz-continue"
		onclick={onContinue}
	>
		{m.lesson_continue_exercises()}
	</button>
</div>

<style>
	.fp-bridge-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.5rem;
	}
	@media (min-width: 640px), (orientation: landscape) and (max-height: 500px) {
		.fp-bridge-grid--compact {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
</style>
