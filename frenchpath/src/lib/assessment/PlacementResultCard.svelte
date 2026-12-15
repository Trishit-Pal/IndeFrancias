<script lang="ts">
	import type { PlacementOutcome } from '$lib/assessment/placement';
	import type { CefrLevel } from '$lib/db/schema';
	import InfoBanner from '$lib/components/InfoBanner.svelte';
	import * as m from '$lib/paraglide/messages';

	let {
		outcome,
		saving,
		saveError,
		onApply
	}: {
		outcome: PlacementOutcome;
		saving: boolean;
		saveError: boolean;
		onApply: (level: CefrLevel, destination: 'lesson' | 'home') => void | Promise<void>;
	} = $props();
</script>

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
			onclick={() => void onApply(outcome.placedLevel, 'lesson')}
			data-testid="placement-apply-start"
		>
			{m.placement_apply_start({ level: outcome.placedLevel })}
		</button>
		<button
			type="button"
			class="btn-secondary text-sm"
			disabled={saving}
			onclick={() => void onApply(outcome.placedLevel, 'home')}
			data-testid="placement-apply-home"
		>
			{m.placement_apply_home()}
		</button>
	</div>
</div>
