<!-- VoyageMap.svelte — Riviera & Terracotta journey atlas (India → Paris).
     Thin coordinator over VoyageHero, VoyageRouteRail, and VoyageLegList. -->
<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import type { UnitSummary } from '$lib/content/schema';
	import type { LessonStatus } from '$lib/db/schema';
	import { buildUnitLegGroups } from './legGroups';
	import VoyageHero from './VoyageHero.svelte';
	import VoyageRouteRail from './VoyageRouteRail.svelte';
	import type { CefrLevel, RouteBand } from './routePath';
	import VoyageLegList from './VoyageLegList.svelte';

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
		pendingGate?: { id: string; label: string } | null;
		reduceMotion: boolean;
		dueCount?: number;
		stats?: Snippet;
	} = $props();

	const CITIES = [
		{ level: 'A1', city: 'Marseille', glyph: 'marseille', color: 'var(--fp-sage)' },
		{ level: 'A2', city: 'Lyon', glyph: 'lyon', color: 'var(--fp-jaipur)' },
		{ level: 'B1', city: 'Bordeaux', glyph: 'bordeaux', color: 'var(--fp-ochre)' },
		{ level: 'B2', city: 'Strasbourg', glyph: 'strasbourg', color: 'var(--fp-seine)' },
		{ level: 'C1', city: 'Paris', glyph: 'paris', color: 'var(--fp-terracotta)' }
	] as const;

	const CEFR_ORDER: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1'];

	function unitStatus(id: string): LessonStatus {
		return states.get(id) ?? 'locked';
	}

	const currentLevel = $derived(units.find((u) => u.id === currentUnitId)?.cefrLevel ?? null);

	const bands = $derived<RouteBand[]>(
		CEFR_ORDER.map((level) => {
			const bandUnits = units.filter((u) => u.cefrLevel === level);
			const completed = bandUnits.filter((u) => unitStatus(u.id) === 'completed').length;
			return {
				level,
				city: CITIES.find((c) => c.level === level)!,
				units: bandUnits,
				completed,
				done: bandUnits.length > 0 && completed === bandUnits.length,
				active: level === currentLevel
			};
		}).filter((b) => b.units.length > 0)
	);

	const activeBand = $derived(
		bands.find((b) => b.level === currentLevel) ??
			bands.find((b) => b.units.some((u) => unitStatus(u.id) !== 'locked')) ??
			bands[0] ??
			null
	);

	let selectedLevel = $state<CefrLevel | null>(null);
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

	const currentIndex = $derived.by(() => {
		const i = bands.findIndex((b) => b.level === activeBand?.level);
		return i < 0 ? 0 : i;
	});

	const progressFraction = $derived.by(() => {
		if (bands.length === 0) return 0;
		if (bands.every((b) => b.done)) return 1;
		return (currentIndex + 1) / bands.length;
	});

	let drawn = $state(false);
	onMount(() => {
		drawn = true;
	});
	const progressOffset = $derived(drawn || reduceMotion ? 1 - progressFraction : 1);

	const currentUnit = $derived(units.find((u) => u.id === currentUnitId) ?? null);
	const legDone = $derived(activeBand?.completed ?? 0);
	const legTotal = $derived(activeBand?.units.length ?? 0);
	const legPct = $derived(legTotal === 0 ? 0 : Math.round((legDone / legTotal) * 100));
</script>

<div class="fp-voyage-map" class:reduce-motion={reduceMotion} data-testid="path-scene">
	{#if activeBand}
		<VoyageHero
			{activeBand}
			{currentIndex}
			totalBands={bands.length}
			{legDone}
			{legTotal}
			{legPct}
			{drawn}
			{reduceMotion}
			{currentUnit}
			{pendingGate}
			{dueCount}
			{stats}
		/>
	{/if}

	<VoyageRouteRail
		{bands}
		viewedLevel={viewedBand?.level ?? null}
		{viewingOther}
		{currentIndex}
		{progressOffset}
		{drawn}
		{reduceMotion}
		onSelectCity={selectCity}
	/>

	{#if viewedBand}
		<VoyageLegList
			{viewedBand}
			activeCityName={activeBand?.city.city ?? null}
			{viewingOther}
			{viewedGroups}
			{viewedAllLocked}
			{states}
			{lockReasons}
			{currentUnitId}
			{reduceMotion}
			onReturnActive={() => (selectedLevel = null)}
		/>
	{/if}
</div>

<style>
	.fp-voyage-map {
		font-family: var(--fp-font-ui);
		min-width: 0;
	}
</style>
