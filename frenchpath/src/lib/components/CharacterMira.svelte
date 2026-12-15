<!-- CharacterMira.svelte — Mira editorial guide medallion (terracotta lotus-compass) -->
<script lang="ts">
	let {
		size = 'md',
		animate = true,
		class: cls = ''
	}: { size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'; animate?: boolean; class?: string } = $props();
</script>

<span
	class="fp-char fp-char--mira fp-char--{size} {animate ? 'fp-medallion-float' : ''} {cls}"
	aria-hidden="true"
>
	<svg viewBox="0 0 64 64" fill="none" class="fp-char-svg">
		<circle cx="32" cy="32" r="30" class="fp-med-disc fp-med-disc--mira" />
		<circle cx="32" cy="32" r="25" class="fp-med-ring" />
		<!-- Minimalist bridge arch & warm terracotta sun -->
		<path d="M16 41 C20 27 44 27 48 41" class="fp-med-stroke" />
		<path d="M22 41 C25 32 39 32 42 41" class="fp-med-stroke fp-med-stroke--muted" />
		<line x1="14" y1="41" x2="50" y2="41" class="fp-med-stroke" />
		<circle cx="32" cy="21" r="4.2" class="fp-med-accent--terra" />
		<path d="M32 12 v2.5 M23.5 16 l1.8 1.8 M40.5 16 l-1.8 1.8" class="fp-med-stroke--terra" />
	</svg>
</span>
