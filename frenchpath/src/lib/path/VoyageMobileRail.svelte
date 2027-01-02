<script lang="ts">
	import { BETA_LEVELS } from '$lib/content/schema';
	import * as m from '$lib/paraglide/messages';
	import CharacterCoco from '$lib/components/CharacterCoco.svelte';
	import { viewport } from '$lib/platform/viewport.svelte';
	import CityGlyph from './CityGlyph.svelte';
	import {
		smoothPath,
		watchRailLayout,
		withBulges,
		type Box,
		type CefrLevel,
		type Pt,
		type RouteBand
	} from './routePath';

	let {
		bands,
		viewedLevel,
		viewingOther,
		currentIndex,
		progressOffset,
		drawn,
		reduceMotion,
		onSelectCity
	}: {
		bands: RouteBand[];
		viewedLevel: CefrLevel | null;
		viewingOther: boolean;
		currentIndex: number;
		progressOffset: number;
		drawn: boolean;
		reduceMotion: boolean;
		onSelectCity: (level: CefrLevel) => void;
	} = $props();

	let railEl = $state<HTMLElement | null>(null);
	let originEl = $state<HTMLElement | null>(null);
	let nodeEls = $state<HTMLElement[]>([]);
	let box = $state<Box>({ w: 0, h: 0 });
	let centers = $state<Pt[]>([]);

	$effect(() => {
		void bands.length;
		void viewport.revision;
		return watchRailLayout(
			railEl,
			() => [originEl, ...nodeEls].filter((el): el is HTMLElement => !!el),
			(measured) => {
				box = measured.box;
				centers = measured.pts;
			}
		);
	});

	const routeVD = $derived(smoothPath(withBulges(centers, 'x', Math.min(28, box.w * 0.12))));
	const marker = $derived<Pt | null>(
		(drawn || reduceMotion ? centers[currentIndex + 1] : centers[0]) ?? null
	);
</script>

<!-- Vertical winding route (<640px portrait phones) -->
<div class="fp-voyage-v-rail" bind:this={railEl}>
	<svg class="fp-meridian-grid" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
		<defs>
			<pattern id="fp-meridian-tile-v" width="36" height="36" patternUnits="userSpaceOnUse">
				<path d="M36 0 H0 V36" fill="none" stroke="currentColor" stroke-width="0.6" />
				<circle cx="0" cy="0" r="1.2" fill="currentColor" />
			</pattern>
		</defs>
		<rect width="100%" height="100%" fill="url(#fp-meridian-tile-v)" />
	</svg>
	{#if box.w > 0}
		<svg class="fp-route-v-svg" viewBox="0 0 {box.w} {box.h}" aria-hidden="true">
			<path class="fp-route-base" d={routeVD} pathLength="1" />
			<path
				class="fp-route-progress"
				d={routeVD}
				pathLength="1"
				style="stroke-dashoffset:{progressOffset}"
			/>
			{#if marker}
				<circle
					class="fp-route-marker"
					r="5"
					style="transform: translate({marker.x}px, {marker.y}px)"
				/>
			{/if}
		</svg>
	{/if}
	<div class="fp-voyage-city-row fp-row-left">
		<div class="fp-voyage-city-info">
			<span class="fp-city-name">Mumbai</span>
			<span class="fp-city-cefr">{m.voyage_departed()}</span>
		</div>
		<div
			class="fp-voyage-city-node-v fp-voyage-city--done"
			style="--city-color:var(--fp-saffron)"
			bind:this={originEl}
		>
			<CityGlyph glyph="mumbai" class="fp-city-glyph" />
		</div>
	</div>
	{#each bands as band, bi (band.level)}
		{@const selected = viewedLevel === band.level}
		<button
			type="button"
			class="fp-voyage-city-row fp-voyage-city-row-btn {bi % 2 === 0
				? 'fp-row-right'
				: 'fp-row-left'}"
			class:fp-voyage-city--selected={selected && viewingOther}
			aria-pressed={selected}
			aria-label={m.voyage_show_city({ city: band.city.city })}
			data-testid="voyage-city-v-{band.level}"
			onclick={() => onSelectCity(band.level)}
		>
			<span class="fp-voyage-city-info">
				<span class="fp-city-name" class:fp-active-city={band.active}>{band.city.city}</span>
				<span class="fp-city-cefr">
					{band.level} · {band.active
						? m.voyage_here()
						: band.done
							? m.voyage_done()
							: m.voyage_ahead()}{#if BETA_LEVELS.has(band.level)}&nbsp;<span class="fp-beta-badge">
							{m.beta_badge()}
						</span>{/if}
				</span>
			</span>
			<span
				class="fp-voyage-city-node-v"
				style="--city-color:{band.city.color}"
				class:fp-voyage-city--done={band.done}
				class:fp-voyage-city--active={band.active}
				class:fp-voyage-city--locked={!band.done && !band.active}
				class:fp-pulse={band.active && !reduceMotion}
				bind:this={nodeEls[bi]}
			>
				{#if band.active}
					<span class="fp-city-marker--v" aria-hidden="true">
						<CharacterCoco size="xs" animate={!reduceMotion} />
					</span>
				{/if}
				<CityGlyph glyph={band.city.glyph} class="fp-city-glyph" />
			</span>
		</button>
	{/each}
</div>

<style>
	.fp-voyage-v-rail {
		display: none;
	}
	@media (max-width: 639px) {
		.fp-voyage-v-rail {
			display: block;
			position: relative;
			padding: 8px 4px 12px;
		}
	}
	.fp-meridian-grid {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		color: var(--fp-ink);
		opacity: 0.055;
		pointer-events: none;
	}
	:global(.dark) .fp-meridian-grid {
		opacity: 0.075;
	}
	.fp-route-v-svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
		overflow: visible;
	}
	.fp-route-base {
		fill: none;
		stroke: color-mix(in srgb, var(--fp-ink) 32%, transparent);
		stroke-width: 2.5;
		stroke-linecap: round;
		stroke-dasharray: 0.0001 0.04;
	}
	.fp-route-progress {
		fill: none;
		stroke: var(--fp-saffron);
		stroke-width: 3;
		stroke-linecap: round;
		stroke-dasharray: 1;
		transition: stroke-dashoffset 1.2s var(--fp-ease-out);
		filter: drop-shadow(0 1px 2px color-mix(in srgb, var(--fp-saffron) 45%, transparent));
	}
	.fp-route-marker {
		fill: var(--fp-saffron);
		stroke: var(--fp-paper);
		stroke-width: 2;
		filter: drop-shadow(0 1px 2px color-mix(in srgb, var(--fp-ink) 30%, transparent));
		transition: transform 1.2s var(--fp-ease-out);
	}
	:global(html.reduce-motion) .fp-route-progress,
	:global(html.reduce-motion) .fp-route-marker {
		transition: none;
	}
	.fp-voyage-v-rail :global(.fp-city-glyph) {
		width: 26px;
		height: 26px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.fp-voyage-city-row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 46px minmax(0, 1fr);
		align-items: center;
		column-gap: 10px;
		margin-bottom: 14px;
		position: relative;
		z-index: 2;
	}
	@media (max-width: 359px) {
		.fp-voyage-city-row {
			grid-template-columns: minmax(0, 1fr) 42px minmax(0, 1fr);
			column-gap: 6px;
		}
	}
	.fp-voyage-city-row-btn {
		width: 100%;
		min-height: 48px;
		padding: 2px 0;
		border: 0;
		border-radius: var(--fp-r-md);
		background: transparent;
		text-align: inherit;
		cursor: pointer;
		touch-action: manipulation;
	}
	.fp-voyage-city-row-btn:focus-visible {
		outline: 2px solid var(--fp-ink);
		outline-offset: 2px;
	}
	.fp-voyage-city-row:last-child {
		margin-bottom: 0;
	}
	.fp-row-left .fp-voyage-city-info {
		grid-column: 1;
		grid-row: 1;
		text-align: right;
	}
	.fp-row-right .fp-voyage-city-info {
		grid-column: 3;
		grid-row: 1;
	}
	.fp-voyage-city-node-v {
		grid-column: 2;
		grid-row: 1;
		position: relative;
		width: 46px;
		height: 46px;
		border: 1px solid var(--fp-border);
		border-radius: 50%;
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		background: var(--fp-paper);
		color: var(--fp-muted);
		box-shadow: var(--fp-elevation-1);
	}
	@media (max-width: 359px) {
		.fp-voyage-city-node-v {
			width: 42px;
			height: 42px;
		}
	}
	.fp-voyage-city--selected .fp-voyage-city-node-v {
		opacity: 1;
		border-style: solid;
		border-color: var(--fp-ink);
		box-shadow:
			var(--fp-elevation-2),
			0 0 0 3px color-mix(in srgb, var(--fp-ink) 25%, transparent);
	}
	.fp-voyage-city-info {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
		overflow-wrap: break-word;
	}
	.fp-city-name {
		font-family: var(--fp-font-display);
		font-weight: 500;
		font-size: 1rem;
		line-height: 1.05;
		color: var(--fp-ink);
	}
	.fp-active-city {
		color: var(--fp-jaipur-text);
		font-size: 1.125rem;
	}
	.fp-city-cefr {
		font-family: var(--fp-font-mono);
		font-size: 0.6875rem;
		letter-spacing: 0.06em;
		color: var(--fp-muted);
	}
	.fp-beta-badge {
		display: inline-block;
		margin-left: 4px;
		padding: 1px 5px;
		font-family: var(--fp-font-mono);
		font-size: 0.625rem;
		font-weight: 500;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		line-height: 1.35;
		vertical-align: middle;
		color: var(--fp-muted);
		border: 1px solid color-mix(in srgb, var(--fp-ink) 25%, transparent);
		border-radius: 999px;
	}
	.fp-voyage-city-node-v.fp-voyage-city--done,
	.fp-voyage-city-node-v.fp-voyage-city--active {
		background: color-mix(in srgb, var(--city-color) 20%, var(--fp-paper));
		border-color: var(--city-color);
		color: color-mix(in srgb, var(--city-color) 75%, var(--fp-ink));
	}
	.fp-voyage-city-node-v.fp-voyage-city--active {
		box-shadow:
			var(--fp-elevation-2),
			0 0 0 4px color-mix(in srgb, var(--city-color) 22%, transparent);
	}
	.fp-voyage-city-node-v.fp-voyage-city--locked {
		border-style: dashed;
		opacity: 0.55;
	}
	.fp-city-marker--v {
		position: absolute;
		top: -20px;
		left: 50%;
		transform: translateX(-50%);
		z-index: 4;
		pointer-events: none;
	}
</style>
