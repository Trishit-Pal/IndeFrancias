<script lang="ts">
	import { BETA_LEVELS, type UnitSummary } from '$lib/content/schema';
	import * as m from '$lib/paraglide/messages';
	import Icon from '$lib/components/Icon.svelte';
	import CharacterCoco from '$lib/components/CharacterCoco.svelte';
	import { viewport } from '$lib/platform/viewport.svelte';
	import CityGlyph, { type CityGlyphKey } from './CityGlyph.svelte';

	export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1';

	export interface RouteBand {
		level: CefrLevel;
		city: {
			level: CefrLevel;
			city: string;
			glyph: CityGlyphKey;
			color: string;
		};
		units: UnitSummary[];
		completed: number;
		done: boolean;
		active: boolean;
	}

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

	type Pt = { x: number; y: number };
	type Box = { w: number; h: number };
	type Measured = { box: Box; pts: Pt[] };

	let hRail = $state<HTMLElement | null>(null);
	let vRail = $state<HTMLElement | null>(null);
	let hNodeEls = $state<HTMLElement[]>([]);
	let vNodeEls = $state<HTMLElement[]>([]);
	let hOriginEl = $state<HTMLElement | null>(null);
	let vOriginEl = $state<HTMLElement | null>(null);
	let hBox = $state<Box>({ w: 0, h: 0 });
	let vBox = $state<Box>({ w: 0, h: 0 });
	let hCenters = $state<Pt[]>([]);
	let vCenters = $state<Pt[]>([]);

	function measure(rail: HTMLElement, nodes: HTMLElement[]): Measured {
		const r = rail.getBoundingClientRect();
		const pts = nodes.filter(Boolean).map((el) => {
			const b = el.getBoundingClientRect();
			return { x: b.left - r.left + b.width / 2, y: b.top - r.top + b.height / 2 };
		});
		return { box: { w: r.width, h: r.height }, pts };
	}

	$effect(() => {
		void bands.length;
		// Re-measure whenever screen orientation or viewport metrics settle (H7).
		void viewport.revision;
		const cleanups: (() => void)[] = [];
		const watch = (
			rail: HTMLElement | null,
			nodes: () => HTMLElement[],
			apply: (measured: Measured) => void
		) => {
			if (!rail) return;
			let raf = 0;
			const run = () => {
				cancelAnimationFrame(raf);
				raf = requestAnimationFrame(() => apply(measure(rail, nodes())));
			};
			run();
			const ro = new ResizeObserver(run);
			ro.observe(rail);
			let fontsCancelled = false;
			if (typeof document !== 'undefined' && document.fonts?.ready) {
				void document.fonts.ready.then(() => {
					if (!fontsCancelled) run();
				});
			}
			cleanups.push(() => {
				fontsCancelled = true;
				ro.disconnect();
				cancelAnimationFrame(raf);
			});
		};
		watch(
			hRail,
			() => [hOriginEl, ...hNodeEls].filter((el): el is HTMLElement => !!el),
			(measured) => ((hBox = measured.box), (hCenters = measured.pts))
		);
		watch(
			vRail,
			() => [vOriginEl, ...vNodeEls].filter((el): el is HTMLElement => !!el),
			(measured) => ((vBox = measured.box), (vCenters = measured.pts))
		);
		return () => cleanups.forEach((c) => c());
	});

	function smoothPath(pts: Pt[]): string {
		if (pts.length < 2) return pts.length === 1 ? `M ${pts[0].x} ${pts[0].y}` : '';
		let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
		for (let i = 0; i < pts.length - 1; i++) {
			const p0 = pts[i - 1] ?? pts[i];
			const p1 = pts[i];
			const p2 = pts[i + 1];
			const p3 = pts[i + 2] ?? p2;
			const c1x = p1.x + (p2.x - p0.x) / 6;
			const c1y = p1.y + (p2.y - p0.y) / 6;
			const c2x = p2.x - (p3.x - p1.x) / 6;
			const c2y = p2.y - (p3.y - p1.y) / 6;
			d += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)} ${c2x.toFixed(2)} ${c2y.toFixed(2)} ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
		}
		return d;
	}

	function withBulges(pts: Pt[], axis: 'x' | 'y', amount: number): Pt[] {
		const out: Pt[] = [];
		pts.forEach((p, i) => {
			out.push(p);
			const n = pts[i + 1];
			if (!n) return;
			const mid = { x: (p.x + n.x) / 2, y: (p.y + n.y) / 2 };
			const sign = i % 2 === 0 ? -1 : 1;
			out.push(
				axis === 'y' ? { ...mid, y: mid.y + sign * amount } : { ...mid, x: mid.x - sign * amount }
			);
		});
		return out;
	}

	const routeD = $derived(smoothPath(withBulges(hCenters, 'y', 10)));
	const routeVD = $derived(smoothPath(withBulges(vCenters, 'x', Math.min(28, vBox.w * 0.12))));

	const hMarker = $derived<Pt | null>(
		(drawn || reduceMotion ? hCenters[currentIndex + 1] : hCenters[0]) ?? null
	);
	const vMarker = $derived<Pt | null>(
		(drawn || reduceMotion ? vCenters[currentIndex + 1] : vCenters[0]) ?? null
	);
</script>

<!-- Horizontal route panorama (>=640px: landscape phones, foldables, tablets, laptops, desktops) -->
<div class="fp-voyage-h-rail" bind:this={hRail}>
	<svg class="fp-meridian-grid" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
		<defs>
			<pattern id="fp-meridian-tile" width="36" height="36" patternUnits="userSpaceOnUse">
				<path d="M36 0 H0 V36" fill="none" stroke="currentColor" stroke-width="0.6" />
				<circle cx="0" cy="0" r="1.2" fill="currentColor" />
			</pattern>
		</defs>
		<rect width="100%" height="100%" fill="url(#fp-meridian-tile)" />
	</svg>

	{#if hBox.w > 0}
		<svg class="fp-route-svg" viewBox="0 0 {hBox.w} {hBox.h}" aria-hidden="true">
			<path class="fp-route-base" d={routeD} pathLength="1" />
			<path
				class="fp-route-progress"
				d={routeD}
				pathLength="1"
				style="stroke-dashoffset:{progressOffset}"
			/>
			{#if hMarker}
				<circle
					class="fp-route-marker"
					r="5"
					style="transform: translate({hMarker.x}px, {hMarker.y}px)"
				/>
			{/if}
		</svg>
	{/if}

	<div class="fp-voyage-city fp-voyage-city--done fp-voyage-city--origin">
		<div class="fp-voyage-city-label">Mumbai</div>
		<div class="fp-voyage-city-sublabel">{m.voyage_departed()}</div>
		<div class="fp-voyage-city-node" style="--city-color:var(--fp-saffron)" bind:this={hOriginEl}>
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
				bind:this={hNodeEls[hi]}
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

<!-- Vertical winding route (<640px portrait phones) -->
<div class="fp-voyage-v-rail" bind:this={vRail}>
	<svg class="fp-meridian-grid" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
		<defs>
			<pattern id="fp-meridian-tile-v" width="36" height="36" patternUnits="userSpaceOnUse">
				<path d="M36 0 H0 V36" fill="none" stroke="currentColor" stroke-width="0.6" />
				<circle cx="0" cy="0" r="1.2" fill="currentColor" />
			</pattern>
		</defs>
		<rect width="100%" height="100%" fill="url(#fp-meridian-tile-v)" />
	</svg>
	{#if vBox.w > 0}
		<svg class="fp-route-v-svg" viewBox="0 0 {vBox.w} {vBox.h}" aria-hidden="true">
			<path class="fp-route-base" d={routeVD} pathLength="1" />
			<path
				class="fp-route-progress"
				d={routeVD}
				pathLength="1"
				style="stroke-dashoffset:{progressOffset}"
			/>
			{#if vMarker}
				<circle
					class="fp-route-marker"
					r="5"
					style="transform: translate({vMarker.x}px, {vMarker.y}px)"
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
			bind:this={vOriginEl}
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
				bind:this={vNodeEls[bi]}
			>
				{#if band.active}
					<span class="fp-city-marker fp-city-marker--v" aria-hidden="true">
						<CharacterCoco size="xs" animate={!reduceMotion} />
					</span>
				{/if}
				<CityGlyph glyph={band.city.glyph} class="fp-city-glyph" />
			</span>
		</button>
	{/each}
</div>

<style>
	/* ── Horizontal route panorama (>=640px) ── */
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
	.fp-voyage-v-rail {
		display: none;
	}
	@media (max-width: 639px) {
		.fp-voyage-h-rail {
			display: none;
		}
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

	.fp-route-svg,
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
	.fp-voyage-city--selected .fp-voyage-city-node,
	.fp-voyage-city--selected .fp-voyage-city-node-v {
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
		font-size: clamp(12px, 1.4vw, 18px);
		line-height: 1.05;
		color: var(--fp-ink);
	}
	.fp-voyage-city-sublabel {
		font-family: var(--fp-font-mono);
		font-size: 10px;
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
			font-size: 11px;
			letter-spacing: 0.14em;
			margin-bottom: 34px;
		}
	}
	.fp-voyage-h-rail :global(.fp-city-glyph),
	.fp-voyage-v-rail :global(.fp-city-glyph) {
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
		font-size: 11px;
		color: var(--fp-muted);
		margin-top: 8px;
	}
	.fp-voyage-city--active .fp-voyage-city-label {
		color: var(--fp-jaipur-text);
		font-size: clamp(14px, 1.6vw, 20px);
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

	/* ── Vertical (<640px) winding route ── */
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
		font-size: 16px;
		line-height: 1.05;
		color: var(--fp-ink);
	}
	.fp-active-city {
		color: var(--fp-jaipur-text);
		font-size: 18px;
	}
	.fp-city-cefr {
		font-family: var(--fp-font-mono);
		font-size: 11px;
		letter-spacing: 0.06em;
		color: var(--fp-muted);
	}
	.fp-beta-badge {
		display: inline-block;
		margin-left: 4px;
		padding: 1px 5px;
		font-family: var(--fp-font-mono);
		font-size: 9px;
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
	}
	.fp-route-marker {
		fill: var(--fp-saffron);
		stroke: var(--fp-paper);
		stroke-width: 2;
		filter: drop-shadow(0 1px 2px color-mix(in srgb, var(--fp-ink) 30%, transparent));
		transition: transform 1.2s var(--fp-ease-out);
	}
</style>
