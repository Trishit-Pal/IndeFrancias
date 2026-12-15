<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		BAND_PASS_THRESHOLD,
		PLACEMENT_BANDS,
		QUESTIONS_PER_BAND,
		applyPlacementLevel,
		evaluatePlacement,
		loadPlacementBand,
		shouldStopAfterBand,
		startingUnitIdForLevel,
		type PlacementBandScore,
		type PlacementOutcome,
		type PlacementQuestion
	} from '$lib/assessment/placement';
	import { gradeExercise, type ExerciseResponse } from '$lib/lesson/engine';
	import { settingsRepo } from '$lib/db';
	import type { CefrLevel } from '$lib/db/schema';
	import type { Lexicon } from '$lib/content/lexicon';
	import Exercise from '$lib/lesson/exercises/Exercise.svelte';
	import ExitGuard from '$lib/components/ExitGuard.svelte';
	import InfoBanner from '$lib/components/InfoBanner.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import * as m from '$lib/paraglide/messages';

	type Phase = 'intro' | 'loading' | 'quiz' | 'result' | 'error';

	let phase = $state<Phase>('intro');
	let bandIndex = $state(0);
	let itemIndex = $state(0);
	let bandItems = $state<PlacementQuestion[]>([]);
	let bandCorrect = $state(0);
	let bandScores = $state<PlacementBandScore[]>([]);
	let response = $state<ExerciseResponse | null>(null);
	let submitted = $state(false);
	let isCorrect = $state(false);
	let outcome = $state<PlacementOutcome | null>(null);
	let saving = $state(false);
	let saveError = $state(false);
	let currentPlaced = $state<CefrLevel | undefined>(undefined);
	let exitGuard = $state<ExitGuard | null>(null);
	let feedbackEl = $state<HTMLElement | null>(null);

	const emptyLexicon: Lexicon = new Map();
	const currentBand = $derived(PLACEMENT_BANDS[bandIndex] ?? 'A1');
	const currentItem = $derived(bandItems[itemIndex] ?? null);
	const totalSteps = PLACEMENT_BANDS.length * QUESTIONS_PER_BAND;
	const answeredCount = $derived(bandIndex * QUESTIONS_PER_BAND + itemIndex + (submitted ? 1 : 0));
	const progressPct = $derived(Math.min(100, Math.round((answeredCount / totalSteps) * 100)));

	onMount(async () => {
		try {
			const settings = await settingsRepo.getSettings();
			currentPlaced = settings.placedLevel;
		} catch {
			// Ignore initial read error; intro still renders cleanly.
		}
	});

	async function startBand(idx: number) {
		phase = 'loading';
		saveError = false;
		try {
			const band = PLACEMENT_BANDS[idx]!;
			bandItems = await loadPlacementBand(band);
			bandIndex = idx;
			itemIndex = 0;
			bandCorrect = 0;
			response = null;
			submitted = false;
			isCorrect = false;
			phase = 'quiz';
		} catch {
			phase = 'error';
		}
	}

	function startQuiz() {
		bandScores = [];
		outcome = null;
		void startBand(0);
	}

	function submitAnswer() {
		if (!currentItem || !response || submitted) return;
		isCorrect = gradeExercise(currentItem.exercise, response);
		if (isCorrect) bandCorrect += 1;
		submitted = true;
		void tick().then(() => feedbackEl?.focus({ preventScroll: true }));
	}

	async function nextStep() {
		if (!submitted) return;
		if (itemIndex + 1 < bandItems.length) {
			itemIndex += 1;
			response = null;
			submitted = false;
			isCorrect = false;
			return;
		}

		const scoreRecord: PlacementBandScore = {
			band: currentBand,
			correct: bandCorrect,
			total: bandItems.length,
			passed: bandCorrect >= BAND_PASS_THRESHOLD
		};
		const updatedScores = [...bandScores, scoreRecord];
		bandScores = updatedScores;

		const hasMoreBands = bandIndex + 1 < PLACEMENT_BANDS.length;
		if (!shouldStopAfterBand(bandCorrect) && hasMoreBands) {
			await startBand(bandIndex + 1);
			return;
		}

		outcome = evaluatePlacement(updatedScores);
		phase = 'result';
	}

	async function applyAndStart(level: CefrLevel) {
		if (saving) return;
		saving = true;
		saveError = false;
		try {
			await applyPlacementLevel(level);
			const targetUnit = startingUnitIdForLevel(level);
			await goto(resolve('/learn/[unitId]', { unitId: targetUnit }));
		} catch {
			saveError = true;
		} finally {
			saving = false;
		}
	}

	async function applyAndGoHome(level: CefrLevel) {
		if (saving) return;
		saving = true;
		saveError = false;
		try {
			await applyPlacementLevel(level);
			await goto(resolve('/'));
		} catch {
			saveError = true;
		} finally {
			saving = false;
		}
	}
</script>

<svelte:head><title>FrenchPath — {m.placement_title()}</title></svelte:head>

<ExitGuard
	bind:this={exitGuard}
	active={() => phase === 'quiz' && (bandIndex > 0 || itemIndex > 0 || submitted)}
	body={m.placement_exit_confirm()}
/>

<main class="page-shell mx-auto max-w-2xl" data-testid="placement-page">
	{#if phase === 'intro'}
		<div class="surface-card space-y-4 p-6">
			<div class="flex items-center justify-between gap-2">
				<span
					class="inline-flex items-center rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary"
				>
					{m.placement_eyebrow()}
				</span>
				<a href={resolve('/')} class="text-sm font-medium text-muted underline">
					{m.common_home()}
				</a>
			</div>

			<h1 class="fp-display-md text-foreground">{m.placement_title()}</h1>
			<p class="text-sm text-muted">{m.placement_intro_desc()}</p>

			<ul class="space-y-2 rounded-lg bg-subtle p-4 text-sm text-foreground">
				<li class="flex items-start gap-2">
					<Icon name="check" size={16} class="mt-0.5 shrink-0 text-primary" />
					<span>{m.placement_rule_1()}</span>
				</li>
				<li class="flex items-start gap-2">
					<Icon name="check" size={16} class="mt-0.5 shrink-0 text-primary" />
					<span>{m.placement_rule_2()}</span>
				</li>
				<li class="flex items-start gap-2">
					<Icon name="check" size={16} class="mt-0.5 shrink-0 text-primary" />
					<span>{m.placement_rule_3()}</span>
				</li>
			</ul>

			{#if currentPlaced}
				<p class="text-xs text-muted" data-testid="placement-current-level">
					{m.placement_current_level({ level: currentPlaced })}
				</p>
			{/if}

			<div class="flex flex-wrap gap-3 pt-2">
				<button
					type="button"
					class="btn-primary text-base"
					onclick={startQuiz}
					data-testid="placement-start"
				>
					{m.placement_start_cta()}
				</button>
				<a href={resolve('/')} class="btn-secondary text-sm">
					{m.placement_start_a1_instead()}
				</a>
			</div>
		</div>
	{:else if phase === 'loading'}
		<div class="surface-card space-y-3 p-6" aria-busy="true">
			<p class="text-sm text-muted" role="status">{m.common_loading()}</p>
			<div class="fp-skeleton h-6 w-40"></div>
			<div class="fp-skeleton h-28 w-full"></div>
		</div>
	{:else if phase === 'error'}
		<InfoBanner variant="error" role="alert">
			<p>{m.placement_load_error()}</p>
			<button type="button" class="btn-secondary mt-3 text-sm" onclick={startQuiz}>
				{m.common_retry()}
			</button>
		</InfoBanner>
	{:else if phase === 'quiz' && currentItem}
		<div class="space-y-5">
			<div class="flex items-center justify-between gap-3">
				<button
					type="button"
					class="btn-secondary text-xs"
					onclick={() => {
						if (exitGuard) exitGuard.requestExit();
						else void goto(resolve('/'));
					}}
					data-testid="placement-exit"
				>
					{m.common_home()}
				</button>
				<span class="fp-figure text-xs font-semibold text-primary" data-testid="placement-band">
					{m.placement_band_progress({
						band: currentBand,
						current: String(itemIndex + 1),
						total: String(bandItems.length)
					})}
				</span>
			</div>

			<div
				class="fp-progress-bar"
				role="progressbar"
				aria-label={m.placement_title()}
				aria-valuenow={progressPct}
				aria-valuemin={0}
				aria-valuemax={100}
			>
				<div class="fp-progress-fill" style="width:{progressPct}%"></div>
			</div>

			<section class="surface-card p-5" data-testid="placement-question">
				{#key `${currentBand}-${itemIndex}`}
					<Exercise
						exercise={currentItem.exercise}
						bind:response
						{submitted}
						lexicon={emptyLexicon}
					/>
				{/key}

				{#if submitted}
					<div
						bind:this={feedbackEl}
						tabindex="-1"
						class="mt-4 rounded-lg border px-4 py-3 text-sm outline-none {isCorrect
							? 'border-sage/40 bg-sage/10 text-sage-text'
							: 'border-terracotta/40 bg-terracotta/10 text-terracotta-text'}"
						data-testid="placement-feedback"
					>
						{isCorrect ? m.lesson_correct() : m.lesson_incorrect()}
					</div>
				{/if}

				<div class="mt-5 flex justify-end">
					{#if !submitted}
						<button
							type="button"
							class="btn-primary text-sm"
							disabled={!response}
							onclick={submitAnswer}
							data-testid="placement-submit"
						>
							{m.lesson_check()}
						</button>
					{:else}
						<button
							type="button"
							class="btn-primary text-sm"
							onclick={() => void nextStep()}
							data-testid="placement-next"
						>
							{m.lesson_continue()}
						</button>
					{/if}
				</div>
			</section>
		</div>
	{:else if phase === 'result' && outcome}
		<div class="surface-card space-y-5 p-6" data-testid="placement-result">
			<div>
				<span
					class="inline-flex items-center rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary"
				>
					{m.placement_result_eyebrow()}
				</span>
				<h1 class="fp-display-md mt-2 text-foreground" data-testid="placement-recommended-level">
					{m.placement_result_heading({ level: outcome.placedLevel })}
				</h1>
				<p class="mt-1.5 text-sm text-muted">
					{outcome.placedLevel === 'A1'
						? m.placement_result_a1_desc()
						: m.placement_result_unlock_desc({ level: outcome.placedLevel })}
				</p>
			</div>

			<ul class="divide-y divide-border rounded-lg border border-border bg-subtle">
				{#each outcome.bandScores as row (row.band)}
					<li class="flex items-center justify-between px-4 py-2.5 text-sm">
						<span class="font-semibold text-foreground">{row.band}</span>
						<span
							class="fp-figure text-xs font-semibold {row.passed ? 'text-sage-text' : 'text-muted'}"
						>
							{row.correct} / {row.total}
						</span>
					</li>
				{/each}
			</ul>

			{#if saveError}
				<InfoBanner variant="error" role="alert">
					{m.save_failed_banner()}
				</InfoBanner>
			{/if}

			<div class="flex flex-wrap gap-3">
				<button
					type="button"
					class="btn-primary text-sm"
					disabled={saving}
					onclick={() => void applyAndStart(outcome!.placedLevel)}
					data-testid="placement-apply-start"
				>
					{m.placement_apply_start({ level: outcome.placedLevel })}
				</button>
				<button
					type="button"
					class="btn-secondary text-sm"
					disabled={saving}
					onclick={() => void applyAndGoHome(outcome!.placedLevel)}
					data-testid="placement-apply-home"
				>
					{m.placement_apply_home()}
				</button>
			</div>
		</div>
	{/if}
</main>
