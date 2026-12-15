<script lang="ts">
	import * as m from '$lib/paraglide/messages';

	export interface HeatmapCell {
		date: string;
		xp: number;
		minutes?: number;
	}

	let { cells }: { cells: readonly HeatmapCell[] } = $props();

	// 12-week practice heatmap: sage ramp built from tokens so both themes adapt automatically.
	const HEAT_COLORS = [
		'color-mix(in srgb, var(--fp-ink) 7%, var(--fp-paper))',
		'color-mix(in srgb, var(--fp-sage) 30%, var(--fp-paper))',
		'color-mix(in srgb, var(--fp-sage) 58%, var(--fp-paper))',
		'var(--fp-sage)'
	];

	function heatLevel(xp: number): number {
		if (xp <= 0) return 0;
		if (xp < 20) return 1;
		if (xp < 50) return 2;
		return 3;
	}

	let selectedIndex = $state<number | null>(null);
	let focusedIndex = $state<number | null>(null);
	let gridEl = $state<HTMLElement | null>(null);

	const activeFocusIndex = $derived(
		focusedIndex !== null && focusedIndex < cells.length
			? focusedIndex
			: Math.max(0, cells.length - 1)
	);
	const totalXp = $derived(cells.reduce((sum, cell) => sum + cell.xp, 0));
	const totalMinutes = $derived(
		Math.round(cells.reduce((sum, cell) => sum + (cell.minutes ?? 0), 0))
	);
	const selectedCell = $derived(selectedIndex !== null ? (cells[selectedIndex] ?? null) : null);

	function onKeydown(event: KeyboardEvent, index: number) {
		if (cells.length === 0) return;
		let next: number | null = null;
		if (event.key === 'ArrowRight') next = Math.min(cells.length - 1, index + 7);
		else if (event.key === 'ArrowLeft') next = Math.max(0, index - 7);
		else if (event.key === 'ArrowDown') next = Math.min(cells.length - 1, index + 1);
		else if (event.key === 'ArrowUp') next = Math.max(0, index - 1);
		else if (event.key === 'Home') next = 0;
		else if (event.key === 'End') next = cells.length - 1;
		if (next === null || next === index) return;
		event.preventDefault();
		focusedIndex = next;
		selectedIndex = next;
		const btn = gridEl?.querySelector<HTMLButtonElement>(`[data-heat-index="${next}"]`);
		btn?.focus();
	}
</script>

<div class="surface-card p-4">
	<div class="fp-heatmap-shell">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<h2 class="fp-serif text-lg text-balance text-foreground" data-testid="heatmap-title">
				{m.progress_activity_title()}
			</h2>
			<div class="flex items-center gap-1.5 text-xs text-muted" aria-hidden="true">
				<span>{m.progress_heatmap_less()}</span>
				{#each HEAT_COLORS as swatch, level (level)}
					<span class="fp-heat-swatch" style="background: {swatch}"></span>
				{/each}
				<span>{m.progress_heatmap_more()}</span>
			</div>
		</div>

		<div class="mt-3 overflow-x-auto pb-1">
			<div
				bind:this={gridEl}
				class="fp-heatmap"
				role="group"
				aria-label={m.progress_heatmap_aria()}
				data-testid="heatmap-grid"
			>
				{#each cells as cell, i (cell.date)}
					{@const selected = selectedIndex === i}
					<button
						type="button"
						class="fp-heat-cell fp-heat-cell--interactive {selected
							? 'fp-heat-cell--selected'
							: ''}"
						style="background: {HEAT_COLORS[heatLevel(cell.xp)]}"
						tabindex={activeFocusIndex === i ? 0 : -1}
						aria-pressed={selected}
						aria-label="{cell.date}: {m.settings_goal_xp({ xp: cell.xp })}"
						data-testid="heatmap-cell"
						data-heat-index={i}
						onclick={() => {
							focusedIndex = i;
							selectedIndex = selected ? null : i;
						}}
						onkeydown={(e) => onKeydown(e, i)}
					></button>
				{/each}
			</div>
		</div>

		<p
			class="fp-figure mt-3 text-xs text-muted"
			role="status"
			aria-live="polite"
			data-testid="heatmap-readout"
		>
			{#if selectedCell}
				{selectedCell.date} · {m.settings_goal_xp({
					xp: selectedCell.xp
				})}{#if selectedCell.minutes && selectedCell.minutes >= 0.5}
					· {m.progress_active_minutes({ minutes: String(Math.round(selectedCell.minutes)) })}
				{/if}
			{:else}
				{m.progress_heatmap_total({ xp: String(totalXp) })}{#if totalMinutes > 0}
					· {m.progress_active_minutes({ minutes: String(totalMinutes) })}
				{/if}
			{/if}
		</p>
	</div>
</div>

<style>
	.fp-heatmap-shell {
		width: fit-content;
		max-width: 100%;
	}
	.fp-heat-swatch {
		display: inline-block;
		width: 11px;
		height: 11px;
		border-radius: 2px;
		border: 1px solid color-mix(in srgb, var(--fp-ink) 12%, transparent);
	}
	.fp-heat-cell--interactive {
		padding: 0;
		cursor: pointer;
		touch-action: manipulation;
	}
	.fp-heat-cell--interactive:focus-visible,
	.fp-heat-cell--selected {
		outline: 2px solid var(--fp-ink);
		outline-offset: 1px;
	}
</style>
