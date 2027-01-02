<script lang="ts">
	import { BETA_LEVELS } from '$lib/content/schema';
	import * as m from '$lib/paraglide/messages';
	import Icon from '$lib/components/Icon.svelte';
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

	const routeD = $derived(smoothPath(withBulges(centers, 'y', 10)));
	const marker = $derived<Pt | null>(
		(drawn || reduceMotion ? centers[currentIndex + 1] : centers[0]) ?? null
	);
</script>

<!-- Horizontal route panorama (>=640px: landscape phones, foldables, tablets, laptops, desktops) -->
<div class="fp-voyage-h-rail" bind:this={railEl}>
	<svg class="fp-meridian-grid" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
		<defs>
			<pattern id="fp-meridian-tile" width="36" height="36" patternUnits="userSpaceOnUse">
				<path d="M36 0 H0 V36" fill="none" stroke="currentColor" stroke-width="0.6" />
				<circle cx="0" cy="0" r="1.2" fill="currentColor" />
			</pattern>
		</defs>
		<rect width="100%" height="100%" fill="url(#fp-meridian-tile)" />
	</svg>

	{#if box.w > 0}
		<svg class="fp-route-svg" viewBox="0 0 {box.w} {box.h}" aria-hidden="true">
			<path class="fp-route-base" d={routeD} pathLength="1" />
			<path
				class="fp-route-progress"
				d={routeD}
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

	<div class="fp-voyage-city fp-voyage-city--done fp-voyage-city--origin">
		<div class="fp-voyage-city-label">Mumbai</div>
		<div class="fp-voyage-city-sublabel">{m.voyage_departed()}</div>
		<div class="fp-voyage-city-node" style="--city-color:var(--fp-saffron)" bind:this={originEl}>
			<CityGlyph glyph="mumbai" class="fp-city-glyph" />
		</div>
		<div class="fp-voyage-city-status"><Icon name="check" size={12} /></div>
	</div>
	{#each bands as band, hi (band.level)}
		{@const selected = viewedLevel === band.level}
		<button
			type="button"
			class="fp-voyage-city fp-voyage-city-btn"
			class:fp-voyage-city--done={band.done}
			class:fp-voyage-city--active={band.active}
			class:fp-voyage-city--selected={selected && viewingOther}
			class:fp-voyage-city--locked={!band.done && !band.active}
			aria-pressed={selected}
			aria-label={m.voyage_show_city({ city: band.city.city })}
			data-testid="voyage-city-{band.level}"
			onclick={() => onSelectCity(band.level)}
		>
			<span class="fp-voyage-city-label">{band.city.city}</span>
			<span class="fp-voyage-city-sublabel">
				{band.level}{#if BETA_LEVELS.has(band.level)}&nbsp;<span class="fp-beta-badge">
						{m.beta_badge()}
					</span>{/if}
			</span>
			<span
				class="fp-voyage-city-node"
				style="--city-color:{band.city.color}"
				class:fp-pulse={band.active && !reduceMotion}
				bind:this={nodeEls[hi]}
			>
				{#if band.active}
					<span class="fp-city-marker" aria-hidden="true">
						<CharacterCoco size="xs" animate={!reduceMotion} />
					</span>
				{/if}
				<CityGlyph glyph={band.city.glyph} class="fp-city-glyph" />
			</span>
			<span class="fp-voyage-city-status">
				{#if band.done}<Icon name="check" size={12} />
					{band.completed}/{band.units.length}{:else if band.active}<Icon name="play" size={12} />
					{band.completed}/{band.units.length}{:else}<Icon name="lock" size={13} />{/if}
			</span>
		</button>
	{/each}
</div>

<style>
	.fp-voyage-h-rail {
		position: relative;
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: minmax(0, 1fr);
		align-items: end;
		gap: clamp(4px, 1vw, 10px);
		min-height: 146px;
		padding: 38px clamp(10px, 2vw, 18px) 16px;
		background: var(--fp-paper);
		border: 1px solid var(--fp-border);
		border-radius: var(--fp-r-xl);
		box-shadow: var(--fp-shadow-card);
		overflow: hidden;
	}
	@media (max-width: 639px) {
		.fp-voyage-h-rail {
			display: none;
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
	.fp-route-svg {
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
	.fp-voyage-city {
		position: relative;
		z-index: 2;
		min-width: 0;
		text-align: center;
	}
	.fp-voyage-city-btn {
		display: flex;
		flex-direction: column;
		align-items: center;
		width: 100%;
		min-width: 0;
		min-height: 44px;
		padding: 4px 2px;
		border: 0;
		border-radius: var(--fp-r-md);
		background: transparent;
		cursor: pointer;
		touch-action: manipulation;
	}
	.fp-voyage-city-btn:focus-visible {
		outline: 2px solid var(--fp-ink);
		outline-offset: 2px;
	}
	@media (hover: hover) and (pointer: fine) {
		.fp-voyage-city-btn:hover .fp-voyage-city-node {
			transform: translateY(-2px);
			box-shadow: var(--fp-elevation-2);
		}
		:global(html.reduce-motion) .fp-voyage-city-btn:hover .fp-voyage-city-node {
			transform: none;
		}
	}
	.fp-voyage-city--selected .fp-voyage-city-node {
		opacity: 1;
		border-style: solid;
		border-color: var(--fp-ink);
		box-shadow:
			var(--fp-elevation-2),
			0 0 0 3px color-mix(in srgb, var(--fp-ink) 25%, transparent);
	}
	.fp-voyage-city-label,
	.fp-voyage-city-sublabel {
		display: block;
		max-width: 100%;
		overflow-wrap: break-word;
	}
	.fp-city-marker {
		position: absolute;
		left: 50%;
		top: -24px;
		transform: translateX(-50%);
		z-index: 4;
		pointer-events: none;
	}
	.fp-voyage-city-label {
		font-family: var(--fp-font-display);
		font-weight: 500;
		font-size: clamp(0.75rem, 0.7rem + 0.55vw, 1.125rem);
		line-height: 1.05;
		color: var(--fp-ink);
	}
	.fp-voyage-city-sublabel {
		font-family: var(--fp-font-mono);
		font-size: 0.6875rem;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--fp-muted);
		margin-bottom: 30px;
	}
	.fp-voyage-city-node {
		position: relative;
		width: 48px;
		height: 48px;
		margin: 0 auto;
		border: 1px solid var(--fp-border);
		border-radius: 50%;
		display: flex;
		align-items: center;
		justify-content: center;
		background: var(--fp-paper);
		color: var(--fp-muted);
		box-shadow: var(--fp-elevation-1);
		transition:
			transform 0.15s var(--fp-ease-out),
			box-shadow 0.15s ease;
	}
	@media (min-width: 900px) {
		.fp-voyage-city-node {
			width: 56px;
			height: 56px;
		}
		.fp-voyage-city-sublabel {
			font-size: 0.6875rem;
			letter-spacing: 0.14em;
			margin-bottom: 34px;
		}
	}
	.fp-voyage-h-rail :global(.fp-city-glyph) {
		width: 26px;
		height: 26px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	@media (min-width: 900px) {
		.fp-voyage-h-rail :global(.fp-city-glyph) {
			width: 30px;
			height: 30px;
		}
	}
	.fp-voyage-city--done .fp-voyage-city-node,
	.fp-voyage-city--active .fp-voyage-city-node {
		background: color-mix(in srgb, var(--city-color) 20%, var(--fp-paper));
		border-color: var(--city-color);
		color: color-mix(in srgb, var(--city-color) 75%, var(--fp-ink));
	}
	.fp-voyage-city--locked .fp-voyage-city-node {
		border-style: dashed;
		opacity: 0.55;
	}
	.fp-voyage-city--active .fp-voyage-city-node {
		width: 56px;
		height: 56px;
		margin-top: -4px;
		box-shadow:
			var(--fp-elevation-2),
			0 0 0 4px color-mix(in srgb, var(--city-color) 22%, transparent);
	}
	@media (min-width: 900px) {
		.fp-voyage-city--active .fp-voyage-city-node {
			width: 66px;
			height: 66px;
			margin-top: -5px;
		}
		.fp-voyage-city--active :global(.fp-city-glyph) {
			width: 34px;
			height: 34px;
		}
	}
	.fp-voyage-city-status {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 4px;
		font-family: var(--fp-font-mono);
		font-size: 0.6875rem;
		color: var(--fp-muted);
		margin-top: 8px;
	}
	.fp-voyage-city--active .fp-voyage-city-label {
		color: var(--fp-jaipur-text);
		font-size: clamp(0.875rem, 0.8rem + 0.6vw, 1.25rem);
	}
	.fp-voyage-city--active .fp-voyage-city-status {
		color: var(--fp-jaipur-text);
	}
	.fp-voyage-city--origin .fp-voyage-city-node {
		width: 44px;
		height: 44px;
	}
	@media (min-width: 900px) {
		.fp-voyage-city--origin .fp-voyage-city-node {
			width: 48px;
			height: 48px;
		}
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
</style>
