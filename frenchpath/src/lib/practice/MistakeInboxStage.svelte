<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import type { NativeLanguage } from '$lib/db/schema';
	import { resolveMistake } from '$lib/db/repositories/mistakes';
	import type { MistakeRetryItem } from '$lib/practice/practiceSnapshot';
	import { gradeExercise, type ExerciseResponse } from '$lib/lesson/engine';
	import { evaluateRubric, type RubricHint } from '$lib/lesson/rubric';
	import { stopSpeaking } from '$lib/audio/tts';
	import Exercise from '$lib/lesson/exercises/Exercise.svelte';
	import CharacterLeo from '$lib/components/CharacterLeo.svelte';
	import CharacterMira from '$lib/components/CharacterMira.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import * as m from '$lib/paraglide/messages';

	let {
		items,
		nativeLanguage,
		onExit
	}: {
		items: readonly MistakeRetryItem[];
		nativeLanguage: NativeLanguage;
		onExit: () => void;
	} = $props();

	const initialItems = untrack(() => [...items]);
	let queue = $state<MistakeRetryItem[]>(initialItems);
	let index = $state(0);
	let response = $state<ExerciseResponse | null>(null);
	let checking = $state(false);
	let submitted = $state(false);
	let correct = $state(false);
	let hintText = $state<string | null>(null);
	let rubricHints = $state<RubricHint[]>([]);
	let clearedCount = $state(0);
	let done = $state(false);
	const requeued = new SvelteSet<string>();

	let hostEl = $state<HTMLElement | null>(null);
	let feedbackEl = $state<HTMLElement | null>(null);

	const totalUnique = initialItems.length;
	const current = $derived(queue[index] ?? null);
	const progressPct = $derived(queue.length === 0 ? 0 : Math.round((index / queue.length) * 100));

	function focusExercise() {
		void tick().then(() => {
			const input = hostEl?.querySelector<HTMLInputElement | HTMLTextAreaElement>(
				'input:not([disabled]), textarea:not([disabled])'
			);
			if (input) input.focus({ preventScroll: true });
			else hostEl?.focus({ preventScroll: true });
		});
	}

	async function check() {
		if (!current || !response || submitted || checking) return;
		checking = true;
		stopSpeaking();
		const isCorrect = gradeExercise(current.exercise, response);
		correct = isCorrect;
		rubricHints =
			(response.type === 'cloze' || response.type === 'translation') && !isCorrect
				? evaluateRubric(response.text, current.exercise, nativeLanguage)
				: [];

		try {
			if (isCorrect) {
				await resolveMistake(current.mistake.id);
				clearedCount += 1;
			} else {
				if ('coachNote' in current.exercise && current.exercise.coachNote) {
					hintText = current.exercise.coachNote;
				} else if (current.exercise.type === 'mcq' && current.exercise.explanation) {
					hintText = current.exercise.explanation;
				}
				if (!requeued.has(current.mistake.id)) {
					requeued.add(current.mistake.id);
					queue = [...queue, current];
				}
			}
		} catch {
			// Do not inflate clearedCount if IndexedDB rejects transiently; keep session playable.
		} finally {
			submitted = true;
			checking = false;
		}

		void tick().then(() => feedbackEl?.focus({ preventScroll: true }));
	}

	function next() {
		stopSpeaking();
		if (index + 1 < queue.length) {
			index += 1;
			response = null;
			submitted = false;
			correct = false;
			hintText = null;
			rubricHints = [];
			focusExercise();
		} else {
			done = true;
		}
	}

	function onSubmit(event: SubmitEvent) {
		event.preventDefault();
		if (submitted) next();
		else if (response !== null && !checking) void check();
	}

	function onKeydown(event: KeyboardEvent) {
		if (done || event.key !== 'Escape') return;
		const target = event.target as HTMLElement | null;
		if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;
		event.preventDefault();
		stopSpeaking();
		onExit();
	}
</script>

<svelte:window onkeydown={onKeydown} />

{#if !done && current}
	<main class="page-shell mx-auto max-w-2xl space-y-5" data-testid="practice-mistakes-stage">
		<div class="flex flex-wrap items-center justify-between gap-2">
			<div class="flex flex-wrap items-center gap-2">
				<span class="fp-practice-badge">{m.practice_mistakes_badge()}</span>
				<span class="text-xs font-medium text-muted">{current.unitTitle}</span>
			</div>
			<div class="flex items-center gap-3">
				<span
					class="fp-figure text-xs font-medium text-muted"
					data-testid="practice-mistakes-counter"
				>
					{index + 1} / {queue.length}
				</span>
				<button
					type="button"
					class="btn-secondary text-sm"
					onclick={() => {
						stopSpeaking();
						onExit();
					}}
					data-testid="practice-mistakes-exit"
				>
					{m.practice_drill_exit()}
				</button>
			</div>
		</div>

		<div class="h-1.5 overflow-hidden rounded-full bg-subtle" aria-hidden="true">
			<div
				class="fp-progress-fill h-full rounded-full bg-terracotta"
				style:width="{progressPct}%"
			></div>
		</div>

		<form onsubmit={onSubmit}>
			{#key `${index}:${current.mistake.id}`}
				<div bind:this={hostEl} tabindex="-1" class="surface-card p-4 outline-none">
					<Exercise
						exercise={current.exercise}
						bind:response
						{submitted}
						{hintText}
						lexicon={current.lexicon}
						coachNote={current.exercise.coachNote ?? null}
					/>
				</div>
			{/key}

			{#if submitted}
				<div
					class="mt-5 flex items-start gap-3 rounded-2xl p-3 text-sm font-medium outline-none {correct
						? 'feedback-correct'
						: 'feedback-incorrect'}"
					data-testid="practice-mistakes-feedback"
					role="status"
					aria-live="polite"
					tabindex="-1"
					bind:this={feedbackEl}
				>
					{#if correct}
						<CharacterLeo size="sm" animate={false} />
					{:else}
						<CharacterMira size="sm" animate={false} />
					{/if}
					<div class="flex flex-col gap-2">
						<span>{correct ? m.lesson_correct() : m.lesson_incorrect()}</span>
						{#each rubricHints as h (h.ruleId)}
							<p class="text-xs text-foreground">
								<strong>{m.rubric_hint_label()}</strong>
								{h.hint}
							</p>
						{/each}
					</div>
				</div>
				<div class="fp-study-actions">
					<button type="submit" class="btn-primary w-full" data-testid="practice-mistakes-continue">
						{index + 1 < queue.length ? m.lesson_continue() : m.lesson_finish()}
					</button>
				</div>
			{:else}
				<div class="fp-study-actions">
					<button
						type="submit"
						class="btn-primary w-full"
						disabled={response === null || checking}
						aria-busy={checking}
						data-testid="practice-mistakes-check"
					>
						{m.lesson_check()}
					</button>
				</div>
			{/if}
		</form>
	</main>
{:else}
	<main class="page-shell mx-auto max-w-2xl" data-testid="practice-mistakes-done">
		<section class="surface-card space-y-4 p-6 text-center">
			<div class="fp-medallion mx-auto" aria-hidden="true">
				<Icon name="check" size={30} />
			</div>
			<h1 class="fp-display-md text-balance text-foreground">
				{m.practice_mistakes_done_title()}
			</h1>
			<p class="mx-auto max-w-md text-sm text-muted">
				{m.practice_mistakes_done_summary({
					cleared: String(clearedCount),
					total: String(totalUnique)
				})}
			</p>
			<div class="flex flex-wrap justify-center gap-2 pt-2">
				<button
					type="button"
					class="btn-primary text-sm"
					onclick={onExit}
					data-testid="practice-mistakes-return"
				>
					{m.nav_practice()}
				</button>
			</div>
		</section>
	</main>
{/if}

<style>
	.fp-practice-badge {
		display: inline-flex;
		align-items: center;
		min-height: 1.75rem;
		padding: 0.2rem 0.65rem;
		border-radius: var(--fp-r-pill);
		font-size: 0.75rem;
		font-weight: 600;
		background: var(--fp-cream);
		color: var(--fp-ink-soft);
		border: 1px solid var(--fp-border);
	}
</style>
