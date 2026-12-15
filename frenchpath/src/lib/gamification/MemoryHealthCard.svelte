<script lang="ts">
	import { resolve } from '$app/paths';
	import * as m from '$lib/paraglide/messages';
	import type { MemoryMaturity, RecallSummary } from './learningAnalytics';

	let {
		maturity,
		recall
	}: {
		maturity: MemoryMaturity;
		recall: RecallSummary;
	} = $props();

	const segments = $derived(
		maturity.total > 0
			? [
					{
						key: 'mature',
						label: m.progress_memory_mature(),
						count: maturity.matureCount,
						pct: (maturity.matureCount / maturity.total) * 100,
						color: 'var(--fp-sage)'
					},
					{
						key: 'young',
						label: m.progress_memory_young(),
						count: maturity.youngCount,
						pct: (maturity.youngCount / maturity.total) * 100,
						color: 'var(--fp-seine)'
					},
					{
						key: 'learning',
						label: m.progress_memory_learning(),
						count: maturity.learningCount,
						pct: (maturity.learningCount / maturity.total) * 100,
						color: 'var(--fp-ochre)'
					},
					{
						key: 'new',
						label: m.progress_memory_new(),
						count: maturity.newCount,
						pct: (maturity.newCount / maturity.total) * 100,
						color: 'var(--fp-border-strong)'
					}
				]
			: []
	);
</script>

<section class="surface-card min-w-0 p-4" data-testid="memory-health">
	<h2 class="fp-serif text-lg text-balance text-foreground">{m.progress_memory_title()}</h2>

	{#if maturity.total === 0}
		<p class="mt-2 text-xs text-muted">{m.progress_memory_empty()}</p>
	{:else}
		<div
			class="mt-3 flex h-3 w-full overflow-hidden rounded-full"
			style="border: 1px solid var(--fp-border); background: var(--fp-paper-warm)"
			role="img"
			aria-label="{m.progress_memory_mature()}: {maturity.matureCount}, {m.progress_memory_young()}: {maturity.youngCount}, {m.progress_memory_learning()}: {maturity.learningCount}, {m.progress_memory_new()}: {maturity.newCount}"
		>
			{#each segments as seg (seg.key)}
				{#if seg.count > 0}
					<div
						class="h-full transition-[width] duration-300"
						style="width: {seg.pct}%; background: {seg.color}"
					></div>
				{/if}
			{/each}
		</div>

		<ul class="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-4">
			{#each segments as seg (seg.key)}
				<li class="flex items-center justify-between gap-2">
					<span class="flex min-w-0 items-center gap-1.5 text-muted">
						<span
							class="h-2.5 w-2.5 shrink-0 rounded-full"
							style="background: {seg.color}"
							aria-hidden="true"
						></span>
						<span class="truncate">{seg.label}</span>
					</span>
					<span class="fp-figure font-semibold text-foreground">{seg.count}</span>
				</li>
			{/each}
		</ul>

		{#if maturity.leechCount > 0}
			<p class="mt-3 border-t border-border pt-2.5 text-xs text-muted" data-testid="memory-leeches">
				{m.progress_memory_leeches({ count: String(maturity.leechCount) })}
				<a
					class="ml-1.5 inline-flex min-h-11 items-center font-semibold text-primary underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]"
					href={resolve('/review')}
				>
					{m.nav_review()} →
				</a>
			</p>
		{/if}
	{/if}

	{#if recall.recallRate !== null}
		<div class="mt-3 border-t border-border pt-3" data-testid="recall-summary">
			<div class="flex flex-wrap items-baseline justify-between gap-2 text-xs">
				<span class="font-medium text-foreground">{m.progress_recall_label()}</span>
				<span class="fp-figure text-muted">
					<strong class="text-foreground">{recall.recallRate}%</strong>
					· {m.progress_recall_target({ percent: String(recall.targetPercent) })}
				</span>
			</div>
			<div
				class="relative mt-2 h-2.5 w-full overflow-hidden rounded-full"
				style="border: 1px solid var(--fp-border); background: var(--fp-paper-warm)"
				role="progressbar"
				aria-label={m.progress_recall_label()}
				aria-valuenow={recall.recallRate}
				aria-valuemin={0}
				aria-valuemax={100}
			>
				<div
					class="h-full rounded-full"
					style="width: {recall.recallRate}%; background: {recall.recallRate >=
					recall.targetPercent - 5
						? 'var(--fp-sage)'
						: 'var(--fp-terracotta)'}"
				></div>
				<span
					class="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-foreground/80"
					style="left: {recall.targetPercent}%"
					aria-hidden="true"
				></span>
			</div>
			{#if recall.medianSeconds !== null}
				<p class="fp-figure mt-1.5 text-[11px] text-muted">
					{m.progress_recall_pace({ seconds: String(recall.medianSeconds) })}
				</p>
			{/if}
		</div>
	{/if}

	<div class="mt-3 border-t border-border pt-2">
		<a
			href={resolve('/lexicon')}
			class="inline-flex min-h-11 items-center text-xs font-semibold text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]"
			data-testid="memory-lexicon-link"
		>
			{m.lexicon_open_link()} →
		</a>
	</div>
</section>
