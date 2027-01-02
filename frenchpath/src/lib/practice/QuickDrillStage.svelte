<script lang="ts">
	import { tick } from 'svelte';
	import type { DifficultyTier, NativeLanguage } from '$lib/db/schema';
	import type { QuickDrillItem } from '$lib/practice/practiceSnapshot';
	import FlipReviewCard from '$lib/srs/FlipReviewCard.svelte';
	import type { ReviewGrade } from '$lib/srs/fsrs';
	import { stopSpeaking, ttsAvailable } from '$lib/audio/tts';
	import { digitKey } from '$lib/utils/digitKey';
	import Icon from '$lib/components/Icon.svelte';
	import * as m from '$lib/paraglide/messages';

	let {
		phase,
		queue,
		index,
		revealed,
		totalUnique,
		firstPassRecalled,
		nativeLanguage,
		difficultyTier,
		onReveal,
		onGrade,
		onRestart,
		onExit
	}: {
		phase: 'active' | 'done';
		queue: readonly QuickDrillItem[];
		index: number;
		revealed: boolean;
		totalUnique: number;
		firstPassRecalled: number;
		nativeLanguage: NativeLanguage;
		difficultyTier: DifficultyTier;
		onReveal: () => void | Promise<void>;
		onGrade: (grade: ReviewGrade) => void | Promise<void>;
		onRestart: () => void | Promise<void>;
		onExit: () => void;
	} = $props();

	let cardArea = $state<HTMLElement>();
	let gradeGroup = $state<HTMLElement>();

	const canSpeak = ttsAvailable();
	const currentItem = $derived(queue[index] ?? null);
	const progressPct = $derived(queue.length === 0 ? 0 : Math.round((index / queue.length) * 100));

	const practiceGrades: readonly { grade: ReviewGrade; label: () => string }[] = [
		{ grade: 'again', label: m.practice_drill_again },
		{ grade: 'good', label: m.practice_drill_got_it }
	];

	$effect(() => {
		if (phase !== 'active') return;
		if (revealed) {
			void tick().then(() => gradeGroup?.focus());
		} else {
			void tick().then(() => cardArea?.focus());
		}
	});

	function handleKeydown(event: KeyboardEvent) {
		if (phase !== 'active') return;
		const target = event.target as HTMLElement | null;
		if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;

		if (event.key === 'Escape') {
			event.preventDefault();
			stopSpeaking();
			onExit();
			return;
		}
		if (!revealed && (event.key === ' ' || event.key === 'Enter')) {
			if (target?.tagName === 'BUTTON' || target?.tagName === 'A') return;
			event.preventDefault();
			void onReveal();
			return;
		}
		if (revealed) {
			const digit = digitKey(event);
			if (digit === 1) {
				event.preventDefault();
				void onGrade('again');
			} else if (digit === 2) {
				event.preventDefault();
				void onGrade('good');
			}
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if phase === 'active' && currentItem}
	<main class="page-shell mx-auto max-w-2xl space-y-5" data-testid="practice-drill-stage">
		<div class="flex flex-wrap items-center justify-between gap-2">
			<span class="fp-practice-badge">{m.practice_drill_badge()}</span>
			<div class="flex items-center gap-3">
				<span class="fp-figure text-xs font-medium text-muted" data-testid="practice-drill-counter">
					{index + 1} / {queue.length}
				</span>
				<button
					type="button"
					class="btn-secondary text-sm"
					onclick={() => {
						stopSpeaking();
						onExit();
					}}
					data-testid="practice-drill-exit"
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

		<div bind:this={cardArea} tabindex="-1" class="outline-none">
			<FlipReviewCard
				content={currentItem.card}
				lexicon={currentItem.lexicon}
				{nativeLanguage}
				{difficultyTier}
				{canSpeak}
				{revealed}
				grading={false}
				grades={practiceGrades}
				flipIntervals={null}
				bind:gradeGroup
				onReveal={() => void onReveal()}
				onGrade={(grade) => void onGrade(grade)}
			/>
		</div>
	</main>
{:else}
	<main class="page-shell mx-auto max-w-2xl" data-testid="practice-drill-done">
		<section class="surface-card space-y-4 p-6 text-center">
			<div class="fp-medallion mx-auto" aria-hidden="true">
				<Icon name="check" size={30} />
			</div>
			<h1 class="fp-display-md text-balance text-foreground">
				{m.practice_drill_done_title()}
			</h1>
			<p class="mx-auto max-w-md text-sm text-muted">
				{m.practice_drill_done_summary({
					count: String(totalUnique),
					recalled: String(firstPassRecalled)
				})}
			</p>
			<div class="flex flex-wrap justify-center gap-2 pt-2">
				<button
					type="button"
					class="btn-primary text-sm"
					onclick={() => void onRestart()}
					data-testid="practice-drill-again-btn"
				>
					{m.practice_drill_again_cta()}
				</button>
				<button type="button" class="btn-secondary text-sm" onclick={onExit}>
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
