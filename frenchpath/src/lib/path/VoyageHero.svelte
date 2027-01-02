<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { BETA_LEVELS, type UnitSummary } from '$lib/content/schema';
	import * as m from '$lib/paraglide/messages';
	import Icon from '$lib/components/Icon.svelte';
	import InfoBanner from '$lib/components/InfoBanner.svelte';
	import CityGlyph, { type CityGlyphKey } from './CityGlyph.svelte';

	export interface ActiveBandInfo {
		level: 'A1' | 'A2' | 'B1' | 'B2' | 'C1';
		city: {
			city: string;
			glyph: CityGlyphKey;
			color: string;
		};
	}

	let {
		activeBand,
		currentIndex,
		totalBands,
		legDone,
		legTotal,
		legPct,
		drawn,
		reduceMotion,
		currentUnit,
		pendingGate,
		dueCount,
		stats
	}: {
		activeBand: ActiveBandInfo;
		currentIndex: number;
		totalBands: number;
		legDone: number;
		legTotal: number;
		legPct: number;
		drawn: boolean;
		reduceMotion: boolean;
		currentUnit: UnitSummary | null;
		pendingGate: { id: string; label: string } | null;
		dueCount: number;
		stats?: Snippet;
	} = $props();

	let showBetaInfo = $state(false);
</script>

<section class="fp-voyage-hero" aria-labelledby="fp-voyage-hero-title" data-testid="voyage-hero">
	<div class="fp-voyage-hero-grid">
		<div class="fp-voyage-hero-primary">
			<div class="fp-voyage-hero-head">
				<CityGlyph
					glyph={activeBand.city.glyph}
					class="fp-voyage-hero-glyph"
					style="--city-color:{activeBand.city.color}"
				/>
				<div class="min-w-0">
					<h3 id="fp-voyage-hero-title" class="fp-voyage-hero-city">
						{m.voyage_you_are_in({ city: activeBand.city.city })}
					</h3>
					<p class="fp-voyage-hero-meta">
						<span class="fp-figure">
							{m.voyage_leg({ n: String(currentIndex + 1), total: String(totalBands) })}
						</span>
						· {m.voyage_lessons_done({ done: String(legDone), total: String(legTotal) })}
						{#if BETA_LEVELS.has(activeBand.level)}&nbsp;<button
								type="button"
								class="fp-beta-badge fp-beta-badge--btn"
								aria-expanded={showBetaInfo}
								data-testid="beta-info-trigger"
								onclick={() => (showBetaInfo = !showBetaInfo)}
							>
								{m.beta_badge()}
							</button>{/if}
					</p>
				</div>
			</div>
			{#if showBetaInfo}
				<InfoBanner variant="note" class="mt-3 text-xs" data-testid="beta-info-banner">
					{m.beta_explain()}
				</InfoBanner>
			{/if}
			{#if stats}
				<div class="fp-voyage-hero-stats">{@render stats()}</div>
			{/if}
			<div class="fp-voyage-hero-bar" aria-hidden="true">
				<div class="fp-voyage-hero-fill" style="width:{drawn || reduceMotion ? legPct : 0}%"></div>
			</div>
		</div>

		<div class="fp-voyage-hero-actions">
			{#if currentUnit}
				<a
					class="btn-primary fp-voyage-hero-cta"
					href={resolve('/learn/[unitId]', { unitId: currentUnit.id })}
					data-testid="voyage-next"
				>
					<Icon name="play" size={18} />
					<span class="fp-voyage-hero-cta-text">
						<span class="fp-voyage-hero-cta-label">{m.voyage_next()}</span>
						<span class="fp-voyage-hero-cta-title">{currentUnit.title}</span>
					</span>
					<Icon name="chevron-right" size={18} />
				</a>
			{:else if pendingGate}
				<a
					class="btn-primary fp-voyage-hero-cta"
					href={resolve('/checkpoint/[groupId]', { groupId: pendingGate.id })}
					data-testid="voyage-next"
				>
					<Icon name="check" size={18} />
					<span class="fp-voyage-hero-cta-text">
						<span class="fp-voyage-hero-cta-label">{m.checkpoint_start()}</span>
						<span class="fp-voyage-hero-cta-title">{pendingGate.label}</span>
					</span>
					<Icon name="chevron-right" size={18} />
				</a>
			{:else}
				<p class="fp-voyage-hero-complete">{m.voyage_complete()}</p>
			{/if}
			{#if dueCount > 0}
				<a class="fp-voyage-hero-due" href={resolve('/review')} data-testid="voyage-review-due">
					<Icon name="review" size={16} />
					<span>
						{dueCount === 1
							? m.home_cards_due_one()
							: m.home_cards_due_other({ count: String(dueCount) })}
					</span>
					<Icon name="chevron-right" size={16} />
				</a>
			{/if}
		</div>
	</div>
</section>

<style>
	.fp-voyage-hero {
		margin-bottom: 14px;
		padding: 16px;
		background: var(--fp-paper);
		border: 1px solid var(--fp-border);
		border-radius: var(--fp-r-xl);
		box-shadow: var(--fp-elevation-2);
	}
	.fp-voyage-hero-grid {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.fp-voyage-hero-primary,
	.fp-voyage-hero-actions {
		min-width: 0;
	}
	/* Compact landscape phones & wide tablets place status left and CTA right so CTA stays above fold. */
	@media (orientation: landscape) and (max-height: 500px) {
		.fp-voyage-hero {
			padding: 12px 14px;
			margin-bottom: 10px;
		}
		.fp-voyage-hero-grid {
			display: grid;
			grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
			align-items: center;
			gap: 14px;
		}
		.fp-voyage-hero-stats {
			margin-top: 8px;
		}
		.fp-voyage-hero-bar {
			margin-top: 8px;
		}
	}
	.fp-voyage-hero-head {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.fp-voyage-hero :global(.fp-voyage-hero-glyph) {
		width: 48px;
		height: 48px;
		flex-shrink: 0;
		padding: 9px;
		border-radius: 50%;
		background: color-mix(in srgb, var(--city-color) 20%, var(--fp-paper));
		border: 1px solid var(--city-color);
		color: color-mix(in srgb, var(--city-color) 75%, var(--fp-ink));
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.fp-voyage-hero-city {
		margin: 0;
		font-family: var(--fp-font-display);
		font-weight: 500;
		font-size: clamp(1.25rem, 1.05rem + 1vw, 1.5rem);
		line-height: 1.1;
		color: var(--fp-ink);
		text-wrap: balance;
		overflow-wrap: break-word;
	}
	.fp-voyage-hero-meta {
		margin: 4px 0 0;
		font-size: 0.75rem;
		color: var(--fp-muted);
	}
	.fp-beta-badge {
		display: inline-block;
		margin-left: 6px;
		padding: 1px 6px;
		font-family: var(--fp-font-mono);
		font-size: 0.625rem;
		font-weight: 500;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		line-height: 1.4;
		vertical-align: middle;
		color: var(--fp-muted);
		border: 1px solid color-mix(in srgb, var(--fp-ink) 25%, transparent);
		border-radius: 999px;
	}
	.fp-beta-badge--btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 44px;
		min-width: 44px;
		background: transparent;
		cursor: pointer;
		padding: 0 10px;
		font-size: 0.6875rem;
		touch-action: manipulation;
	}
	@media (hover: hover) and (pointer: fine) {
		.fp-beta-badge--btn:hover {
			border-color: var(--fp-ink);
			color: var(--fp-ink);
		}
	}
	.fp-beta-badge--btn:focus-visible {
		outline: 2px solid var(--fp-ink);
		outline-offset: 2px;
	}
	.fp-voyage-hero-stats {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		margin-top: 12px;
	}
	.fp-voyage-hero-bar {
		margin-top: 12px;
		height: 6px;
		border-radius: 3px;
		background: var(--fp-paper-warm);
		overflow: hidden;
	}
	.fp-voyage-hero-fill {
		height: 100%;
		border-radius: 3px;
		background: var(--fp-saffron);
		transition: width 1.2s var(--fp-ease-out);
	}
	:global(html.reduce-motion) .fp-voyage-hero-fill {
		transition: none;
	}
	.fp-voyage-hero-cta {
		width: 100%;
		justify-content: space-between;
		gap: 10px;
		text-align: left;
	}
	.fp-voyage-hero-cta-text {
		display: flex;
		flex: 1;
		min-width: 0;
		flex-direction: column;
	}
	.fp-voyage-hero-cta-label {
		font-size: 0.75rem;
		font-weight: 500;
	}
	.fp-voyage-hero-cta-title {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		font-size: 0.9375rem;
		line-height: 1.25;
	}
	.fp-voyage-hero-due {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-top: 10px;
		min-height: 44px;
		padding: 0 4px;
		font-size: 0.875rem;
		font-weight: 600;
		color: var(--fp-jaipur-text);
		text-decoration: none;
	}
	.fp-voyage-hero-due span {
		flex: 1;
		min-width: 0;
	}
	.fp-voyage-hero-due:focus-visible {
		outline: 2px solid var(--fp-ink);
		outline-offset: 2px;
		border-radius: var(--fp-r-sm);
	}
	.fp-voyage-hero-complete {
		margin: 0;
		font-family: var(--fp-font-display);
		font-style: italic;
		color: var(--fp-sage-text);
	}
</style>
