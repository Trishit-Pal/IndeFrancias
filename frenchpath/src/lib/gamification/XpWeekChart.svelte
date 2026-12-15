<script lang="ts">
	import * as m from '$lib/paraglide/messages';

	export interface WeekXpDay {
		date: string;
		label: string;
		xp: number;
	}

	let {
		days,
		weekReviewed
	}: {
		days: readonly WeekXpDay[];
		weekReviewed: number;
	} = $props();

	let selectedIndex = $state<number | null>(null);
	const maxXp = $derived(Math.max(1, ...days.map((d) => d.xp)));
	const selectedDay = $derived(selectedIndex !== null ? (days[selectedIndex] ?? null) : null);
</script>

<section class="surface-card min-w-0 p-4 lg:col-span-2" aria-label={m.progress_xp_chart()}>
	<div class="flex flex-wrap items-baseline justify-between gap-2">
		<h2 class="text-sm font-semibold text-balance text-foreground">
			{m.progress_xp_chart()}
		</h2>
		<p class="fp-figure text-xs text-muted" aria-live="polite" data-testid="xp-bar-readout">
			{#if selectedDay}
				{selectedDay.date} · {m.settings_goal_xp({ xp: selectedDay.xp })}
			{:else}
				<span data-testid="weekly-reviews">
					{m.progress_weekly_reviews({ count: weekReviewed })}
				</span>
			{/if}
		</p>
	</div>
	{#if selectedDay}
		<p class="sr-only" data-testid="weekly-reviews">
			{m.progress_weekly_reviews({ count: weekReviewed })}
		</p>
	{/if}

	<div class="mt-4 overflow-x-auto pb-1">
		<div
			class="fp-xp-chart flex min-w-[20.5rem] items-end justify-between gap-1.5 md:min-w-0 md:gap-3"
			data-testid="xp-chart"
		>
			{#each days as day, i (day.date)}
				{@const active = selectedIndex === i}
				{@const pct = day.xp > 0 ? Math.max(8, Math.round((day.xp / maxXp) * 100)) : 4}
				<button
					type="button"
					class="fp-xp-col flex h-full min-w-[2.75rem] flex-1 flex-col items-center justify-end gap-1 rounded-lg px-0.5 py-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)] {active
						? 'bg-subtle'
						: ''}"
					aria-pressed={active}
					aria-label="{day.date}: {m.settings_goal_xp({ xp: day.xp })}"
					onclick={() => (selectedIndex = active ? null : i)}
				>
					<span class="flex w-full flex-1 flex-col items-center justify-end gap-1">
						<span
							class="fp-figure shrink-0 text-[11px] font-semibold {day.xp > 0
								? 'text-foreground'
								: 'text-muted'}"
						>
							{day.xp}
						</span>
						<span class="flex w-full flex-1 items-end justify-center">
							<span
								class="fp-progress-fill block w-full max-w-10 rounded-t bg-saffron {active
									? 'ring-2 ring-[var(--fp-ink)]'
									: ''}"
								style="height: {pct}%"
								aria-hidden="true"
							></span>
						</span>
					</span>
					<span class="fp-figure shrink-0 text-[11px] whitespace-nowrap text-muted md:text-xs">
						{day.label}
					</span>
				</button>
			{/each}
		</div>
	</div>
</section>

<style>
	.fp-xp-chart {
		height: clamp(8.5rem, 26dvh, 10.5rem);
	}
	.fp-xp-col {
		border: 0;
		background: transparent;
		cursor: pointer;
		touch-action: manipulation;
	}
</style>
