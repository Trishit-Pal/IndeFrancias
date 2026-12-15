<script lang="ts">
	import type { CefrLevel, RouteBand } from './routePath';
	import VoyageDesktopRail from './VoyageDesktopRail.svelte';
	import VoyageMobileRail from './VoyageMobileRail.svelte';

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
</script>

<VoyageDesktopRail
	{bands}
	{viewedLevel}
	{viewingOther}
	{currentIndex}
	{progressOffset}
	{drawn}
	{reduceMotion}
	{onSelectCity}
/>

<VoyageMobileRail
	{bands}
	{viewedLevel}
	{viewingOther}
	{currentIndex}
	{progressOffset}
	{drawn}
	{reduceMotion}
	{onSelectCity}
/>
