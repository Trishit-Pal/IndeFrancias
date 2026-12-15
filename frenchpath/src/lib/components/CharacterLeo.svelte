<!-- CharacterLeo.svelte — Léo editorial mastery medallion (verdigris Mediterranean swallow) -->
<script lang="ts">
	let {
		size = 'md',
		animate = true,
		class: cls = ''
	}: { size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'; animate?: boolean; class?: string } = $props();
</script>

<span
	class="fp-char fp-char--leo fp-char--{size} {animate ? 'fp-medallion-float' : ''} {cls}"
	aria-hidden="true"
>
	<svg viewBox="0 0 64 64" fill="none" class="fp-char-svg">
		<circle cx="32" cy="32" r="30" class="fp-med-disc fp-med-disc--leo" />
		<circle cx="32" cy="32" r="25" class="fp-med-ring" />
		<!-- Minimalist soaring swallow over a coastal wave -->
		<path
			d="M16 33 C23 26 29 27 33 32 C37 24 44 20 50 22 C44 27 41 33 35 37 C31 40 25 40 20 38"
			class="fp-med-stroke--verdigris"
		/>
		<path d="M27 34 L18 42 M33 36 L27 44" class="fp-med-stroke--verdigris" />
		<path d="M18 47 Q32 42 46 47" class="fp-med-stroke fp-med-stroke--muted" />
		<circle cx="42" cy="24.5" r="1.4" class="fp-med-accent--verdigris" />
	</svg>
</span>
