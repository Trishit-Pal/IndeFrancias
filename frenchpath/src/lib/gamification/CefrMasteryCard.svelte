<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import type { CefrLevel } from '$lib/db/schema';
	import * as m from '$lib/paraglide/messages';
	import type { CefrBandMastery } from './learningAnalytics';

	let { bands }: { bands: readonly CefrBandMastery[] } = $props();

	const BAND_COLORS: Record<CefrLevel, string> = {
		A1: 'var(--fp-sage)',
		A2: 'var(--fp-jaipur)',
		B1: 'var(--fp-ochre)',
		B2: 'var(--fp-seine)',
		C1: 'var(--fp-terracotta)'
	};
</script>

<section class="surface-card min-w-0 p-4" data-testid="cefr-mastery">
	<h2 class="text-sm font-semibold text-balance text-foreground">{m.progress_cefr_title()}</h2>

	<ul class="mt-3 space-y-2.5">
		{#each bands as band (band.level)}
			<li>
				<div class="flex items-center justify-between gap-2 text-xs">
					<span class="flex items-center gap-1.5 font-semibold text-foreground">
						<span class="fp-figure">{band.level}</span>
						{#if band.milestonePassed}
							<span class="inline-flex text-sage-text" aria-label={band.level}>
								<Icon name="check" size={14} />
							</span>
						{/if}
					</span>
					<span class="fp-figure text-muted">
						{m.progress_cefr_units({
							done: String(band.completed),
							total: String(band.total)
						})}
					</span>
				</div>
				<div
					class="mt-1 h-2 w-full overflow-hidden rounded-full"
					style="border: 1px solid var(--fp-border); background: var(--fp-paper-warm)"
					role="progressbar"
					aria-label={band.level}
					aria-valuenow={band.pct}
					aria-valuemin={0}
					aria-valuemax={100}
				>
					<div
						class="h-full rounded-full transition-[width] duration-300"
						style="width: {band.pct}%; background: {BAND_COLORS[band.level]}"
					></div>
				</div>
			</li>
		{/each}
	</ul>
</section>
