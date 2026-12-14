<!-- frenchpath/src/lib/components/LessonComplete.svelte -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import * as m from '$lib/paraglide/messages';
	import Icon from '$lib/components/Icon.svelte';
	import type { CompleteOutcome } from '$lib/lesson/complete';
	import type { GateDefinition } from '$lib/lesson/gates';
	import { formatGateLabel } from '$lib/i18n/formatters';

	let {
		score,
		correctCount,
		total,
		outcome,
		nextUnitId = null,
		nextGate = null,
		reducedMotion = false,
		onShare
	}: {
		score: number;
		correctCount: number;
		total: number;
		outcome: CompleteOutcome | null;
		/** The next unlocked lesson, if any: continuing is the primary action. */
		nextUnitId?: string | null;
		/** Newly unlocked checkpoint gate when finishing a leg boundary unit. */
		nextGate?: GateDefinition | null;
		reducedMotion?: boolean;
		onShare: () => void;
	} = $props();
</script>

<div class="surface-card p-6 text-center lg:mx-auto lg:max-w-lg" data-testid="summary">
	<span class="fp-medallion {score >= 80 ? '' : 'fp-medallion--quiet'}" aria-hidden="true">
		<Icon name={score >= 80 ? 'spark' : 'flame'} size={34} />
	</span>
	<h1 class="fp-display-md mt-3 text-foreground {reducedMotion ? '' : 'fp-stamp-in'}">
		{m.lesson_complete()}
	</h1>
	<p class="mt-1 text-muted">
		{m.lesson_score_line({ score, correct: correctCount, total })}
	</p>
	{#if outcome && outcome.goalXp > 0}
		<p class="fp-figure mt-1 text-sm font-medium text-saffron-text" data-testid="xp-awarded">
			{outcome.isNewBest ? m.lesson_new_best() : ''} +{outcome.goalXp} XP
		</p>
	{:else}
		<p class="mt-1 text-sm text-muted" data-testid="practice-note">
			{m.lesson_practice_note({ best: outcome?.bestScore ?? score })}
		</p>
	{/if}
	<p class="mt-1 text-sm text-muted">{m.lesson_srs_note()}</p>
	<button
		type="button"
		class="btn-secondary mt-4 w-full"
		data-testid="share-lesson"
		onclick={onShare}
	>
		{m.share_progress()}
	</button>
	<div class="mt-3 grid gap-3">
		{#if nextUnitId}
			<a
				class="btn-primary block"
				href={resolve('/learn/[unitId]', { unitId: nextUnitId })}
				data-testid="next-lesson"
			>
				{m.voyage_next()}
			</a>
		{:else if nextGate}
			<a
				class="btn-primary block"
				href={resolve('/checkpoint/[groupId]', { groupId: nextGate.id })}
				data-testid="next-checkpoint"
			>
				{m.lesson_start_checkpoint({ label: formatGateLabel(nextGate) })}
			</a>
		{/if}
		<a
			class="{nextUnitId || nextGate ? 'btn-secondary' : 'btn-primary'} block"
			href={resolve('/review')}
		>
			{m.lesson_review_now()}
		</a>
		<a class="btn-secondary block" href={resolve('/')}>{m.common_back_to_path()}</a>
	</div>
</div>

<style>
	.fp-stamp-in {
		animation: fp-stamp 0.6s ease-out both;
	}
</style>
