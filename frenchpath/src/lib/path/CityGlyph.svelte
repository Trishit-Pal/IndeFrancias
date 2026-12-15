<script lang="ts">
	export type CityGlyphKey = 'mumbai' | 'marseille' | 'lyon' | 'bordeaux' | 'strasbourg' | 'paris';

	let {
		glyph,
		class: klass = '',
		style = ''
	}: {
		glyph: CityGlyphKey;
		class?: string;
		style?: string;
	} = $props();
</script>

<svg class={klass} {style} viewBox="0 0 24 24" aria-hidden="true">
	{#if glyph === 'mumbai'}
		<path d="M4.5 20V11.5a7.5 7.5 0 0 1 15 0V20" />
		<path d="M8.5 20v-5.5a3.5 3.5 0 0 1 7 0V20" />
		<path d="M3 20h18" />
		<path d="M12 2.5V4" />
	{:else if glyph === 'marseille'}
		<path d="M4.5 16.5 H19.5 L17.5 20 H6.5 Z" />
		<path d="M12 4 V16.5" />
		<path d="M12 5 L18 15 H12 Z" />
	{:else if glyph === 'lyon'}
		<path d="M5 15.5 A7 7 0 0 1 19 15.5" />
		<path d="M3.5 15.5 H20.5" />
		<path d="M12 6 V8" />
		<circle cx="12" cy="5.2" r="1.1" />
	{:else if glyph === 'bordeaux'}
		<path d="M12 3.5 V6.4" />
		<path d="M12 5 Q15 4.2 15.6 6.6" />
		<circle cx="10" cy="9" r="1.9" />
		<circle cx="14" cy="9" r="1.9" />
		<circle cx="12" cy="12" r="1.9" />
		<circle cx="8.6" cy="12.6" r="1.9" />
		<circle cx="15.4" cy="12.6" r="1.9" />
		<circle cx="12" cy="15.4" r="1.9" />
	{:else if glyph === 'strasbourg'}
		<path d="M12 3.2 L8 20 H16 Z" />
		<path d="M12 1 V3.2 M10.7 1.9 H13.3" />
		<path d="M11 20 V16.4 A1 1 0 0 1 13 16.4 V20" />
		<circle cx="12" cy="13" r="1.2" />
	{:else if glyph === 'paris'}
		<path d="M6.5 20 C9 13 11 8 12 3 C13 8 15 13 17.5 20" />
		<path d="M8.7 13 H15.3" />
		<path d="M7.3 17 H16.7" />
		<path d="M6.5 20 H17.5" />
	{/if}
</svg>
