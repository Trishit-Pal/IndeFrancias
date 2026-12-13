<!-- VoyageMap.svelte — L'Indigo Express journey map (India → Paris) -->
<!-- The app's signature: an SVG vintage-airline route threading five CEFR   -->
<!-- cities, its marigold progress line "drawing in" to the learner's        -->
<!-- current stop, custom line-art landmark medallions, Coco stationed at    -->
<!-- the current city, and a faint jali lattice behind it all. Horizontal    -->
<!-- route panorama on desktop, vertical winding route on mobile. City       -->
<!-- labels stay HTML (reliable a11y/e2e text), the route is an SVG layer.   -->
<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { BETA_LEVELS, type UnitSummary } from '$lib/content/schema';
	import type { LessonStatus } from '$lib/db/schema';
	import * as m from '$lib/paraglide/messages';
	import Icon from '$lib/components/Icon.svelte';
	import InfoBanner from '$lib/components/InfoBanner.svelte';
	import CharacterCoco from '$lib/components/CharacterCoco.svelte';
	import { buildUnitLegGroups } from './legGroups';

	let {
		units,
		states,
		lockReasons,
		currentUnitId,
		pendingGate = null,
		reduceMotion = false,
		dueCount = 0,
		stats
	}: {
		units: UnitSummary[];
		states: Map<string, LessonStatus>;
		lockReasons: Map<string, string | null>;
		currentUnitId: string | undefined;
		/** Open checkpoint when no unit is available. The hero's one filled action. */
		pendingGate?: { id: string; label: string } | null;
		reduceMotion: boolean;
		/** Cards due for review; >0 adds the review link to the hero (the loop's other half). */
		dueCount?: number;
		/** Today's figures (streak, goal) shown in the hero so they sit in the first viewport. */
		stats?: Snippet;
	} = $props();

	// ── Voyage city config (line-art glyph keyed by `glyph`) ──
	const CITIES = [
		{ level: 'A1', city: 'Marseille', glyph: 'marseille', color: 'var(--fp-sage)' },
		{ level: 'A2', city: 'Lyon', glyph: 'lyon', color: 'var(--fp-jaipur)' },
		{ level: 'B1', city: 'Bordeaux', glyph: 'bordeaux', color: 'var(--fp-saffron)' },
		{ level: 'B2', city: 'Strasbourg', glyph: 'strasbourg', color: 'var(--fp-seine)' },
		{ level: 'C1', city: 'Paris', glyph: 'paris', color: 'var(--fp-terracotta)' }
	] as const;

	type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1';
	const CEFR_ORDER: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1'];

	function unitStatus(id: string): LessonStatus {
		return states.get(id) ?? 'locked';
	}

	const bands = $derived(
		CEFR_ORDER.map((level) => ({
			level,
			city: CITIES.find((c) => c.level === level)!,
			units: units.filter((u) => u.cefrLevel === level)
		})).filter((b) => b.units.length > 0)
	);

	const currentLevel = $derived(units.find((u) => u.id === currentUnitId)?.cefrLevel ?? null);

	const activeBand = $derived(
		bands.find((b) => b.level === currentLevel) ??
			bands.find((b) => b.units.some((u) => unitStatus(u.id) !== 'locked')) ??
			bands[0] ??
			null
	);

	// The learner can tap any city along the route to preview its units; the hero stays on activeBand.
	let selectedLevel = $state<CefrLevel | null>(null);
	let showBetaInfo = $state(false);
	const viewedBand = $derived(bands.find((b) => b.level === selectedLevel) ?? activeBand);
	const viewingOther = $derived(
		!!viewedBand && !!activeBand && viewedBand.level !== activeBand.level
	);
	const viewedGroups = $derived(
		viewedBand ? buildUnitLegGroups(viewedBand.units, states, lockReasons) : []
	);
	const viewedAllLocked = $derived(
		viewedBand ? viewedBand.units.every((u) => unitStatus(u.id) === 'locked') : false
	);

	function selectCity(level: CefrLevel) {
		selectedLevel = level === activeBand?.level ? null : level;
	}

	function completedCount(band: { units: UnitSummary[] }) {
		return band.units.filter((u) => unitStatus(u.id) === 'completed').length;
	}
	function bandDone(band: { units: UnitSummary[] }) {
		return band.units.length > 0 && completedCount(band) === band.units.length;
	}
	function isCurrentLevel(level: string) {
		return level === currentLevel;
	}

	// Index of the learner's current city along the route, for the progress fill.
	const currentIndex = $derived.by(() => {
		const i = bands.findIndex((b) => b.level === activeBand?.level);
		return i < 0 ? 0 : i;
	});
	// Fraction of the route the marigold line reveals: reach the current city, or
	// the whole way once every band is complete.
	// The route starts at Mumbai (departure stop), so there are bands.length
	// segments and the ink reaches the current city at (currentIndex + 1) of them.
	const progressFraction = $derived.by(() => {
		if (bands.length === 0) return 0;
		if (bands.every(bandDone)) return 1;
		return (currentIndex + 1) / bands.length;
	});

	// ── SVG route geometry ──
	// The route is drawn in each rail's own pixel space: every city node's centre
	// is measured (and re-measured on resize) and the svg's viewBox equals the
	// rail's size, 1:1. A stretched viewBox + non-scaling stroke made Chromium
	// mis-place the pathLength dash pattern (stray marigold dashes at 0%).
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
		void bands.length; // re-measure when the set of stops changes
		const cleanups: (() => void)[] = [];
		const watch = (
			rail: HTMLElement | null,
			nodes: () => HTMLElement[],
			apply: (m: Measured) => void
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
			cleanups.push(() => {
				ro.disconnect();
				cancelAnimationFrame(raf);
			});
		};
		watch(
			hRail,
			() => [hOriginEl, ...hNodeEls].filter((el): el is HTMLElement => !!el),
			(m) => ((hBox = m.box), (hCenters = m.pts))
		);
		watch(
			vRail,
			() => [vOriginEl, ...vNodeEls].filter((el): el is HTMLElement => !!el),
			(m) => ((vBox = m.box), (vCenters = m.pts))
		);
		return () => cleanups.forEach((c) => c());
	});

	/** Catmull-Rom → cubic Bézier for a smooth route through the points. */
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

	/** A gentle alternating bulge between stops so the line reads as a route, not a ruler. */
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

	// Draw-in: progress line reveals from nothing to progressFraction on mount.
	// Under reduced motion it starts revealed (no flash, no transition).
	let drawn = $state(false);
	onMount(() => {
		drawn = true;
	});
	const progressOffset = $derived(drawn || reduceMotion ? 1 - progressFraction : 1);

	// The marigold "train" starts at the first stop and arrives at today's as the ink draws.
	const hMarker = $derived<Pt | null>(
		(drawn || reduceMotion ? hCenters[currentIndex + 1] : hCenters[0]) ?? null
	);
	const vMarker = $derived<Pt | null>(
		(drawn || reduceMotion ? vCenters[currentIndex + 1] : vCenters[0]) ?? null
	);

	// Hero: today's stop and the next lesson, first in the first viewport.
	const currentUnit = $derived(units.find((u) => u.id === currentUnitId) ?? null);
	const legDone = $derived(activeBand ? completedCount(activeBand) : 0);
	const legTotal = $derived(activeBand?.units.length ?? 0);
	const legPct = $derived(legTotal === 0 ? 0 : Math.round((legDone / legTotal) * 100));
</script>

{#snippet glyph(key: string)}
	{#if key === 'mumbai'}
		<path d="M4.5 20V11.5a7.5 7.5 0 0 1 15 0V20" />
		<path d="M8.5 20v-5.5a3.5 3.5 0 0 1 7 0V20" />
		<path d="M3 20h18" />
		<path d="M12 2.5V4" />
	{:else if key === 'marseille'}
		<path d="M4.5 16.5 H19.5 L17.5 20 H6.5 Z" />
		<path d="M12 4 V16.5" />
		<path d="M12 5 L18 15 H12 Z" />
	{:else if key === 'lyon'}
		<path d="M5 15.5 A7 7 0 0 1 19 15.5" />
		<path d="M3.5 15.5 H20.5" />
		<path d="M12 6 V8" />
		<circle cx="12" cy="5.2" r="1.1" />
	{:else if key === 'bordeaux'}
		<path d="M12 3.5 V6.4" />
		<path d="M12 5 Q15 4.2 15.6 6.6" />
		<circle cx="10" cy="9" r="1.9" />
		<circle cx="14" cy="9" r="1.9" />
		<circle cx="12" cy="12" r="1.9" />
		<circle cx="8.6" cy="12.6" r="1.9" />
		<circle cx="15.4" cy="12.6" r="1.9" />
		<circle cx="12" cy="15.4" r="1.9" />
	{:else if key === 'strasbourg'}
		<path d="M12 3.2 L8 20 H16 Z" />
		<path d="M12 1 V3.2 M10.7 1.9 H13.3" />
		<path d="M11 20 V16.4 A1 1 0 0 1 13 16.4 V20" />
		<circle cx="12" cy="13" r="1.2" />
	{:else if key === 'paris'}
		<path d="M6.5 20 C9 13 11 8 12 3 C13 8 15 13 17.5 20" />
		<path d="M8.7 13 H15.3" />
		<path d="M7.3 17 H16.7" />
		<path d="M6.5 20 H17.5" />
	{/if}
{/snippet}

<div class="fp-voyage-map" class:reduce-motion={reduceMotion} data-testid="path-scene">
	<!-- Hero: where you are on the way to Paris, and the next lesson, in one glance -->
	{#if activeBand}
		<section
			class="fp-voyage-hero"
			aria-labelledby="fp-voyage-hero-title"
			data-testid="voyage-hero"
		>
			<div class="fp-voyage-hero-head">
				<svg
					class="fp-voyage-hero-glyph"
					viewBox="0 0 24 24"
					aria-hidden="true"
					style="--city-color:{activeBand.city.color}"
				>
					{@render glyph(activeBand.city.glyph)}
				</svg>
				<div class="min-w-0">
					<h3 id="fp-voyage-hero-title" class="fp-voyage-hero-city">
						{m.voyage_you_are_in({ city: activeBand.city.city })}
					</h3>
					<p class="fp-voyage-hero-meta">
						<span class="fp-figure">
							{m.voyage_leg({ n: String(currentIndex + 1), total: String(bands.length) })}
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
		</section>
	{/if}

	<!-- Desktop: horizontal route panorama -->
	<div class="fp-voyage-h-rail" bind:this={hRail}>
		<!-- Jali lattice backdrop (one of two places the texture appears app-wide) -->
		<svg class="fp-jali" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
			<defs>
				<pattern
					id="fp-jali-tile"
					width="30"
					height="30"
					patternUnits="userSpaceOnUse"
					patternTransform="rotate(45)"
				>
					<circle cx="15" cy="15" r="6.5" fill="none" stroke="currentColor" stroke-width="1" />
					<path d="M15 0 V30 M0 15 H30" stroke="currentColor" stroke-width="0.6" />
				</pattern>
			</defs>
			<rect width="100%" height="100%" fill="url(#fp-jali-tile)" />
		</svg>

		<!-- Route: dotted base + marigold progress ink + the arriving train dot -->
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
				<svg class="fp-city-glyph" viewBox="0 0 24 24" aria-hidden="true">
					{@render glyph('mumbai')}
				</svg>
			</div>
			<div class="fp-voyage-city-status"><Icon name="check" size={12} /></div>
		</div>
		{#each bands as band, hi (band.level)}
			{@const done = bandDone(band)}
			{@const active = isCurrentLevel(band.level)}
			{@const selected = viewedBand?.level === band.level}
			<button
				type="button"
				class="fp-voyage-city fp-voyage-city-btn"
				class:fp-voyage-city--done={done}
				class:fp-voyage-city--active={active}
				class:fp-voyage-city--selected={selected && viewingOther}
				class:fp-voyage-city--locked={!done && !active}
				aria-pressed={selected}
				aria-label={m.voyage_show_city({ city: band.city.city })}
				data-testid="voyage-city-{band.level}"
				onclick={() => selectCity(band.level)}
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
					class:fp-pulse={active && !reduceMotion}
					bind:this={hNodeEls[hi]}
				>
					{#if active}
						<span class="fp-city-marker" aria-hidden="true">
							<CharacterCoco size="xs" animate={!reduceMotion} />
						</span>
					{/if}
					<svg class="fp-city-glyph" viewBox="0 0 24 24" aria-hidden="true">
						{@render glyph(band.city.glyph)}
					</svg>
				</span>
				<span class="fp-voyage-city-status">
					{#if done}<Icon name="check" size={12} />
						{completedCount(band)}/{band.units.length}{:else if active}<Icon
							name="play"
							size={12}
						/>
						{completedCount(band)}/{band.units.length}{:else}<Icon name="lock" size={13} />{/if}
				</span>
			</button>
		{/each}
	</div>

	<!-- Mobile: vertical winding route -->
	<div class="fp-voyage-v-rail" bind:this={vRail}>
		<svg class="fp-jali fp-jali--v" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
			<defs>
				<pattern
					id="fp-jali-tile-v"
					width="30"
					height="30"
					patternUnits="userSpaceOnUse"
					patternTransform="rotate(45)"
				>
					<circle cx="15" cy="15" r="6.5" fill="none" stroke="currentColor" stroke-width="1" />
					<path d="M15 0 V30 M0 15 H30" stroke="currentColor" stroke-width="0.6" />
				</pattern>
			</defs>
			<rect width="100%" height="100%" fill="url(#fp-jali-tile-v)" />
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
				<svg class="fp-city-glyph" viewBox="0 0 24 24" aria-hidden="true">
					{@render glyph('mumbai')}
				</svg>
			</div>
		</div>
		{#each bands as band, bi (band.level)}
			{@const done = bandDone(band)}
			{@const active = isCurrentLevel(band.level)}
			{@const selected = viewedBand?.level === band.level}
			<button
				type="button"
				class="fp-voyage-city-row fp-voyage-city-row-btn {bi % 2 === 0
					? 'fp-row-right'
					: 'fp-row-left'}"
				class:fp-voyage-city--selected={selected && viewingOther}
				aria-pressed={selected}
				aria-label={m.voyage_show_city({ city: band.city.city })}
				data-testid="voyage-city-v-{band.level}"
				onclick={() => selectCity(band.level)}
			>
				<span class="fp-voyage-city-info">
					<span class="fp-city-name" class:fp-active-city={active}>{band.city.city}</span>
					<span class="fp-city-cefr">
						{band.level} · {active
							? m.voyage_here()
							: done
								? m.voyage_done()
								: m.voyage_ahead()}{#if BETA_LEVELS.has(band.level)}&nbsp;<span
								class="fp-beta-badge"
							>
								{m.beta_badge()}
							</span>{/if}
					</span>
				</span>
				<span
					class="fp-voyage-city-node-v"
					style="--city-color:{band.city.color}"
					class:fp-voyage-city--done={done}
					class:fp-voyage-city--active={active}
					class:fp-voyage-city--locked={!done && !active}
					class:fp-pulse={active && !reduceMotion}
					bind:this={vNodeEls[bi]}
				>
					{#if active}
						<span class="fp-city-marker fp-city-marker--v" aria-hidden="true">
							<CharacterCoco size="xs" animate={!reduceMotion} />
						</span>
					{/if}
					<svg class="fp-city-glyph" viewBox="0 0 24 24" aria-hidden="true">
						{@render glyph(band.city.glyph)}
					</svg>
				</span>
			</button>
		{/each}
	</div>

	<!-- Viewed leg: the selected (or current) city's lessons — grouped by checkpoint leg -->
	{#if viewedBand}
		<div class="fp-voyage-leg" data-testid="voyage-leg">
			<div class="fp-voyage-leg-head">
				<p class="fp-voyage-leg-label">
					<svg class="fp-leg-glyph" viewBox="0 0 24 24" aria-hidden="true">
						{@render glyph(viewedBand.city.glyph)}
					</svg>
					<span>{viewedBand.city.city} · {viewedBand.level}</span>
					{#if BETA_LEVELS.has(viewedBand.level)}<span class="fp-beta-badge">
							{m.beta_badge()}
						</span>{/if}
				</p>
				{#if viewingOther && activeBand}
					<button
						type="button"
						class="btn-secondary min-h-11 px-3 py-1.5 text-xs"
						data-testid="voyage-return-active"
						onclick={() => (selectedLevel = null)}
					>
						{m.voyage_back_to_current({ city: activeBand.city.city })}
					</button>
				{/if}
			</div>

			{#if viewedAllLocked}
				<InfoBanner variant="note" class="mb-3 text-xs" data-testid="voyage-city-locked-note">
					{m.voyage_city_locked_note({ city: viewedBand.city.city })}
				</InfoBanner>
			{/if}

			{#snippet unitList(list: UnitSummary[], hideReasons: boolean)}
				<ul class="fp-lesson-nodes">
					{#each list as unit (unit.id)}
						{@const st = unitStatus(unit.id)}
						{@const isCur = unit.id === currentUnitId}
						<li>
							<a
								href={st !== 'locked' ? resolve('/learn/[unitId]', { unitId: unit.id }) : undefined}
								class="fp-lesson-node"
								class:fp-lesson-node--done={st === 'completed'}
								class:fp-lesson-node--current={isCur}
								class:fp-lesson-node--locked={st === 'locked'}
								class:fp-pulse={isCur && !reduceMotion}
								data-testid="unit-card"
								aria-label={st === 'locked'
									? `${unit.title} – ${m.voyage_locked()}. ${lockReasons.get(unit.id) ?? ''}`
									: `${unit.title} – ${st === 'completed' ? m.voyage_done() : m.voyage_available()}`}
							>
								<span class="fp-lesson-node-icon" aria-hidden="true">
									{#if st === 'completed'}✓{:else if isCur}<Icon
											name="play"
											size={14}
										/>{:else}<Icon name="lock" size={14} />{/if}
								</span>
								<span class="fp-lesson-node-text">
									<span class="fp-lesson-node-title">{unit.title}</span>
									{#if st === 'locked' && !hideReasons}
										<span class="fp-lesson-node-reason">
											{lockReasons.get(unit.id) ?? m.voyage_locked()}
										</span>
									{/if}
								</span>
							</a>
						</li>
					{/each}
				</ul>
			{/snippet}

			{#if viewedGroups.length <= 1}
				{@render unitList(viewedBand.units, viewedAllLocked)}
			{:else}
				<div class="fp-leg-groups">
					{#each viewedGroups as group (group.id)}
						{@const groupLocked = group.lockReason !== null}
						<details class="fp-leg-group" open={group.openByDefault} data-testid="voyage-leg-group">
							<summary class="fp-leg-group-summary">
								<span class="fp-leg-group-heading">
									<span class="fp-leg-group-title">
										{m.voyage_leg_units({
											start: String(group.fromOrder),
											end: String(group.toOrder)
										})}
									</span>
									{#if groupLocked && !viewedAllLocked && group.lockReason}
										<span class="fp-leg-group-reason">{group.lockReason}</span>
									{/if}
								</span>
								<span class="fp-leg-group-meta">
									{#if groupLocked}<Icon name="lock" size={13} />{/if}
									<span class="fp-figure">{group.completedCount}/{group.units.length}</span>
									<span class="fp-leg-group-chevron" aria-hidden="true">
										<Icon name="chevron-right" size={15} />
									</span>
								</span>
							</summary>
							<div class="fp-leg-group-body">
								{@render unitList(group.units, viewedAllLocked || groupLocked)}
							</div>
						</details>
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</div>

<style>
	.fp-voyage-map {
		font-family: var(--fp-font-ui);
	}

	/* ── Horizontal (desktop) route panorama ── */
	.fp-voyage-h-rail {
		position: relative;
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: 1fr;
		align-items: end;
		gap: 10px;
		min-height: 148px;
		padding: 40px 16px 18px;
		background: var(--fp-paper);
		border: 1px solid var(--fp-border);
		border-radius: var(--fp-r-xl);
		box-shadow: var(--fp-elevation-2);
		overflow: hidden;
	}
	.fp-voyage-v-rail {
		display: none;
	}
	@media (max-width: 1023px) {
		.fp-voyage-h-rail {
			display: none;
		}
		.fp-voyage-v-rail {
			display: block;
			position: relative;
			padding: 8px 4px 12px;
		}
	}

	.fp-jali {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		color: var(--fp-ink);
		opacity: 0.08;
		pointer-events: none;
	}
	:global(.dark) .fp-jali {
		opacity: 0.1;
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
		/* pathLength="1" makes these fractions of the route: a near-zero dash +
		   round cap = a dot, one every 4% of the route (~25 dots; 2% merges
		   into a solid line at desktop width). */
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
	:global(html.reduce-motion) .fp-route-progress {
		transition: none;
	}

	.fp-voyage-city {
		position: relative;
		z-index: 2;
		text-align: center;
	}
	.fp-voyage-city-btn {
		display: flex;
		flex-direction: column;
		align-items: center;
		width: 100%;
		min-width: 0;
		padding: 4px 2px;
		border: 0;
		border-radius: var(--fp-r-md);
		background: transparent;
		cursor: pointer;
	}
	.fp-voyage-city-btn:focus-visible {
		outline: 2px solid var(--fp-ink);
		outline-offset: 2px;
	}
	.fp-voyage-city-btn:hover .fp-voyage-city-node {
		transform: translateY(-2px);
		box-shadow: var(--fp-elevation-2);
	}
	:global(html.reduce-motion) .fp-voyage-city-btn:hover .fp-voyage-city-node {
		transform: none;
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
		font-size: clamp(13px, 1.5vw, 18px);
		line-height: 1;
		color: var(--fp-ink);
	}
	.fp-voyage-city-sublabel {
		font-family: var(--fp-font-mono);
		font-size: 11px;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--fp-muted);
		margin-bottom: 34px;
	}
	.fp-voyage-city-node {
		position: relative;
		width: 56px;
		height: 56px;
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
	.fp-city-glyph {
		width: 30px;
		height: 30px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
		stroke-linejoin: round;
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
		width: 66px;
		height: 66px;
		margin-top: -5px;
		box-shadow:
			var(--fp-elevation-2),
			0 0 0 4px color-mix(in srgb, var(--city-color) 22%, transparent);
	}
	.fp-voyage-city--active .fp-city-glyph {
		width: 34px;
		height: 34px;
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
		font-size: 20px;
	}
	.fp-voyage-city--active .fp-voyage-city-status {
		color: var(--fp-jaipur-text);
	}

	/* ── Vertical (mobile) winding route ── */
	/* Rows are a minmax(0,1fr) / 46px / minmax(0,1fr) grid so every node sits on the centre spine. */
	.fp-voyage-city-row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 46px minmax(0, 1fr);
		align-items: center;
		column-gap: 10px;
		margin-bottom: 14px;
		position: relative;
		z-index: 2;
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
		line-height: 1;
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
	/* Quiet, factual "beta" marker on AI-drafted levels — a hairline pill in the
	   muted mono voice, never an alarm colour (SPEC invariant 6). */
	.fp-beta-badge {
		display: inline-block;
		margin-left: 6px;
		padding: 1px 6px;
		font-family: var(--fp-font-mono);
		font-size: 9px;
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
		background: transparent;
		cursor: pointer;
		padding: 3px 8px;
		font-size: 11px;
	}
	.fp-beta-badge--btn:hover {
		border-color: var(--fp-ink);
		color: var(--fp-ink);
	}
	.fp-beta-badge--btn:focus-visible {
		outline: 2px solid var(--fp-ink);
		outline-offset: 2px;
	}
	.fp-voyage-city-node-v {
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
	.fp-voyage-city-node-v .fp-city-glyph {
		width: 26px;
		height: 26px;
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

	/* ── Active-leg lesson nodes (ticket stubs) ── */
	.fp-voyage-leg {
		margin-top: 16px;
		padding: 16px;
		background: var(--fp-paper);
		border: 1px solid var(--fp-border);
		border-radius: var(--fp-r-xl);
		box-shadow: var(--fp-elevation-2);
	}
	.fp-voyage-leg-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		margin-bottom: 12px;
	}
	.fp-voyage-leg-label {
		font-family: var(--fp-font-display);
		font-weight: 500;
		font-size: 18px;
		color: var(--fp-ink);
		margin: 0;
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.fp-leg-groups {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.fp-leg-group {
		border: 1px solid var(--fp-border);
		border-radius: var(--fp-r-md);
		background: var(--fp-cream);
		overflow: hidden;
	}
	.fp-leg-group-summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		min-height: 44px;
		padding: 8px 12px;
		cursor: pointer;
		list-style: none;
	}
	.fp-leg-group-summary::-webkit-details-marker {
		display: none;
	}
	.fp-leg-group-summary:focus-visible {
		outline: 2px solid var(--fp-ink);
		outline-offset: -2px;
	}
	.fp-leg-group-heading {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.fp-leg-group-title {
		font-size: 13px;
		font-weight: 600;
		color: var(--fp-ink);
	}
	.fp-leg-group-reason {
		font-size: 12px;
		color: var(--fp-muted);
	}
	.fp-leg-group-meta {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		flex-shrink: 0;
		font-size: 12px;
		color: var(--fp-muted);
	}
	.fp-leg-group-chevron {
		display: inline-flex;
		transition: transform 0.15s var(--fp-ease-out);
	}
	.fp-leg-group[open] .fp-leg-group-chevron {
		transform: rotate(90deg);
	}
	:global(html.reduce-motion) .fp-leg-group-chevron {
		transition: none;
	}
	.fp-leg-group-body {
		padding: 0 10px 10px;
	}
	.fp-leg-glyph {
		width: 22px;
		height: 22px;
		fill: none;
		stroke: var(--fp-jaipur);
		stroke-width: 1.6;
		stroke-linecap: round;
		stroke-linejoin: round;
		flex-shrink: 0;
	}
	.fp-lesson-nodes {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 8px;
	}
	@media (min-width: 640px) {
		.fp-lesson-nodes {
			grid-template-columns: 1fr 1fr;
		}
	}
	/* Ticket-stub: perforated left edge via a dashed rule + notch feel. */
	.fp-lesson-node {
		position: relative;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 11px 13px;
		border: 1px solid var(--fp-border);
		border-radius: var(--fp-r-md);
		background: var(--fp-paper);
		color: inherit;
		text-decoration: none;
		box-shadow: var(--fp-elevation-1);
		transition:
			transform 0.14s var(--fp-ease-out),
			box-shadow 0.14s ease,
			border-color 0.14s ease;
	}
	.fp-lesson-node:hover {
		transform: translateY(-2px);
		box-shadow: var(--fp-elevation-2);
		border-color: color-mix(in srgb, var(--fp-ink) 30%, var(--fp-paper));
	}
	:global(html.reduce-motion) .fp-lesson-node:hover {
		transform: none;
	}
	.fp-lesson-node:focus-visible {
		outline: 2px solid var(--fp-ink);
		outline-offset: 2px;
	}
	.fp-lesson-node-icon {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 30px;
		height: 30px;
		flex-shrink: 0;
		border: 1px solid var(--fp-border);
		border-radius: 50%;
		font-size: 14px;
		font-weight: 700;
		color: var(--fp-muted);
		background: var(--fp-cream);
	}
	.fp-lesson-node-text {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.fp-lesson-node-title {
		font-size: 14px;
		font-weight: 600;
		line-height: 1.15;
		color: var(--fp-ink);
	}
	.fp-lesson-node-reason {
		font-size: 12px;
		line-height: 1.2;
		color: var(--fp-muted);
	}
	.fp-lesson-node--done {
		background: color-mix(in srgb, var(--fp-sage) 15%, var(--fp-paper));
		border-color: color-mix(in srgb, var(--fp-sage) 45%, var(--fp-border));
	}
	.fp-lesson-node--done .fp-lesson-node-icon {
		background: var(--fp-sage);
		border-color: var(--fp-sage);
		color: #fff;
	}
	.fp-lesson-node--current {
		border-color: var(--fp-jaipur);
		box-shadow:
			var(--fp-elevation-1),
			0 0 0 2px color-mix(in srgb, var(--fp-jaipur) 30%, transparent);
	}
	.fp-lesson-node--current .fp-lesson-node-icon {
		background: var(--fp-saffron);
		border-color: var(--fp-saffron);
		color: var(--fp-ink);
	}
	/* Locked stubs dim the icon, not the text: text stays --fp-muted (AA). */
	.fp-lesson-node--locked {
		border-style: dashed;
		box-shadow: none;
		pointer-events: none;
		cursor: not-allowed;
	}
	.fp-lesson-node--locked .fp-lesson-node-title {
		color: var(--fp-muted);
		font-weight: 500;
	}
	.fp-lesson-node--locked .fp-lesson-node-icon {
		opacity: 0.6;
	}

	/* ── Hero: today's stop + next lesson (all breakpoints; first thing on a phone) ── */
	.fp-voyage-hero {
		margin-bottom: 14px;
		padding: 16px;
		background: var(--fp-paper);
		border: 1px solid var(--fp-border);
		border-radius: var(--fp-r-xl);
		box-shadow: var(--fp-elevation-2);
	}
	.fp-voyage-hero-head {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.fp-voyage-hero-glyph {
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
		font-size: 24px;
		line-height: 1.1;
		color: var(--fp-ink);
		text-wrap: balance;
	}
	.fp-voyage-hero-meta {
		margin: 4px 0 0;
		font-size: 12px;
		color: var(--fp-muted);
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
	.fp-voyage-hero-cta {
		margin-top: 14px;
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
		/* No opacity: white on the rose fill is 5.2:1 only at full strength. */
		font-size: 12px;
		font-weight: 500;
	}
	.fp-voyage-hero-cta-title {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		font-size: 15px;
		line-height: 1.25;
	}
	.fp-voyage-hero-due {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-top: 10px;
		min-height: 44px;
		padding: 0 4px;
		font-size: 14px;
		font-weight: 600;
		color: var(--fp-jaipur-text);
		text-decoration: none;
	}
	.fp-voyage-hero-due span {
		flex: 1;
	}
	.fp-voyage-hero-due:focus-visible {
		outline: 2px solid var(--fp-ink);
		outline-offset: 2px;
		border-radius: var(--fp-r-sm);
	}
	.fp-jali--v {
		opacity: 0.06;
	}
	:global(.dark) .fp-jali--v {
		opacity: 0.09;
	}
	.fp-voyage-city--origin .fp-voyage-city-node {
		width: 48px;
		height: 48px;
	}
	.fp-voyage-city--origin .fp-city-glyph {
		width: 26px;
		height: 26px;
	}
	.fp-voyage-hero-complete {
		margin: 12px 0 0;
		font-family: var(--fp-font-display);
		font-style: italic;
		color: var(--fp-sage-text);
	}

	/* ── Vertical route: same stroke-dashoffset ink as the desktop rail, plus the train dot ── */
	.fp-route-v-svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
		overflow: visible;
	}
	.fp-route-marker {
		fill: var(--fp-saffron);
		stroke: var(--fp-paper);
		stroke-width: 2;
		filter: drop-shadow(0 1px 2px color-mix(in srgb, var(--fp-ink) 30%, transparent));
		transition: transform 1.2s var(--fp-ease-out);
	}
	:global(html.reduce-motion) .fp-route-marker,
	:global(html.reduce-motion) .fp-voyage-hero-fill {
		transition: none;
	}
</style>
