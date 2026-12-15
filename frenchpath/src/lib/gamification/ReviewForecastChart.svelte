<script lang="ts">
	import * as m from '$lib/paraglide/messages';
	import type { ForecastDay } from './learningAnalytics';

	let { days }: { days: readonly ForecastDay[] } = $props();

	let selectedIndex = $state<number | null>(null);
	const totalScheduled = $derived(days.reduce((sum, d) => sum + d.count, 0));
	const maxCount = $derived(Math.max(1, ...days.map((d) => d.count)));
	const selectedDay = $derived(selectedIndex !== null ? (days[selectedIndex] ?? null) : null);
</script>

<section
	class="surface-card min-w-0 p-4"
	aria-label={m.progress_forecast_title()}
	data-testid="review-forecast-chart"
>
	<div class="flex flex-wrap items-baseline justify-between gap-2">
		<h2 class="text-sm font-semibold text-balance text-foreground">
			{m.progress_forecast_title()}
		</h2>
		<p class="fp-figure text-xs text-muted" aria-live="polite" data-testid="forecast-readout">
			{#if selectedDay}
				{m.progress_forecast_day_readout({
					date: selectedDay.isToday ? m.progress_forecast_today() : selectedDay.date,
					count: String(selectedDay.count)
				})}
			{:else}
				{m.progress_forecast_total({ count: String(totalScheduled) })}
			{/if}
		</p>
	</div>

	<div class="mt-4 overflow-x-auto pb-1">
		<div
			class="fp-forecast-chart flex min-w-[20.5rem] items-end justify-between gap-1.5 md:min-w-0 md:gap-2.5"
		>
			{#each days as day, i (day.date)}
				{@const active = selectedIndex === i}
				{@const pct = day.count > 0 ? Math.max(10, Math.round((day.count / maxCount) * 100)) : 4}
				{@const dayLabel = day.isToday ? m.progress_forecast_today() : day.label}
				<button
					type="button"
					class="fp-forecast-col flex h-full min-w-[2.75rem] flex-1 flex-col items-center justify-end gap-1 rounded-lg px-0.5 py-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)] {active
						? 'bg-subtle'
						: ''}"
					aria-pressed={active}
					aria-label={m.progress_forecast_day_readout({
						date: dayLabel,
						count: String(day.count)
					})}
					onclick={() => (selectedIndex = active ? null : i)}
				>
					<span class="flex w-full flex-1 flex-col items-center justify-end gap-1">
						<span
							class="fp-figure shrink-0 text-[11px] font-semibold {day.count > 0
								? 'text-foreground'
								: 'text-muted'}"
						>
							{day.count}
						</span>
						<span class="flex w-full flex-1 items-end justify-center">
							<span
								class="fp-progress-fill block w-full max-w-9 rounded-t {active
									? 'ring-2 ring-[var(--fp-ink)]'
									: ''}"
								style="height: {pct}%; background: {day.isToday
									? 'var(--fp-primary)'
									: 'var(--fp-seine)'}"
								aria-hidden="true"
							></span>
						</span>
					</span>
					<span
						class="fp-figure shrink-0 text-[11px] whitespace-nowrap {day.isToday
							? 'font-semibold text-primary'
							: 'text-muted'}"
					>
						{dayLabel}
					</span>
				</button>
			{/each}
		</div>
	</div>
</section>

<style>
	.fp-forecast-chart {
		height: clamp(7.5rem, 22dvh, 9.5rem);
	}
	.fp-forecast-col {
		border: 0;
		background: transparent;
		cursor: pointer;
		touch-action: manipulation;
	}
</style>
