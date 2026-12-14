<!-- CharacterCoco.svelte — Coco editorial companion medallion (ceramic line-art cat; olive laurel at Level 5+) -->
<script lang="ts">
	let {
		size = 'md',
		animate = true,
		level = 1,
		class: cls = ''
	}: {
		size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
		animate?: boolean;
		level?: number;
		class?: string;
	} = $props();
	const isMaster = $derived(level >= 5);
</script>

<span
	class="fp-char fp-char--coco fp-char--{size} {animate ? 'fp-medallion-float' : ''} {cls}"
	aria-hidden="true"
>
	<svg viewBox="0 0 64 64" fill="none" class="fp-char-svg">
		<circle cx="32" cy="32" r="30" class="fp-med-disc fp-med-disc--coco" />
		<circle cx="32" cy="32" r="25" class="fp-med-ring" />
		{#if isMaster}
			<!-- Level 5+ olive & terracotta crest arc -->
			<path d="M21 17 Q32 10 43 17" class="fp-med-stroke--olive" />
			<circle cx="32" cy="12.5" r="2.2" class="fp-med-accent--terra" />
		{/if}
		<!-- Modernist geometric cat head -->
		<path
			d="M21 31 L20 20 L28 25 C30.6 24.4 33.4 24.4 36 25 L44 20 L43 31 C45.2 35.5 44 43.5 38 46.5 C34.2 48.3 29.8 48.3 26 46.5 C20 43.5 18.8 35.5 21 31 Z"
			class="fp-med-stroke"
		/>
		<circle cx="27.5" cy="34" r="1.7" class="fp-med-fill-ink" />
		<circle cx="36.5" cy="34" r="1.7" class="fp-med-fill-ink" />
		<circle cx="32" cy="38.2" r="1.9" class="fp-med-accent--terra" />
		<path d="M29.5 41.2 Q32 43.2 34.5 41.2" class="fp-med-stroke" />
		<path
			d="M15 36.5 L22 37.5 M15.5 40.5 L22 39.8 M49 36.5 L42 37.5 M48.5 40.5 L42 39.8"
			class="fp-med-stroke fp-med-stroke--muted"
		/>
	</svg>
</span>
