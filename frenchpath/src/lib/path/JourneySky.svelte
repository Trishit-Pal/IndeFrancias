<!-- JourneySky.svelte — calm sunlit Mediterranean linen wash backdrop. -->
<!-- Purely decorative: a warm terracotta-apricot glow fading into pure  -->
<!-- linen canvas and soft coastal mist, with a hairline meridian grid.  -->
<div class="fp-sky" aria-hidden="true"></div>

<style>
	.fp-sky {
		position: absolute;
		z-index: -1;
		inset: 0 0 calc(-5rem - env(safe-area-inset-bottom)) 0;
		overflow: hidden;
		pointer-events: none;
		background:
			radial-gradient(
				60rem 28rem at 12% 0%,
				color-mix(in srgb, var(--fp-sky-mumbai) 85%, transparent),
				transparent 72%
			),
			radial-gradient(
				54rem 32rem at 92% 18%,
				color-mix(in srgb, var(--fp-sky-paris) 75%, transparent),
				transparent 70%
			),
			var(--fp-canvas);
	}
	@media (min-width: 1024px) {
		.fp-sky {
			inset: 0 0 -1.5rem 0;
		}
	}
	/* Whisper-quiet architectural meridian lines (no animation, zero clutter). */
	.fp-sky::after {
		content: '';
		position: absolute;
		inset: 0;
		background-image:
			linear-gradient(
				to right,
				color-mix(in srgb, var(--fp-ink) 3.5%, transparent) 1px,
				transparent 1px
			),
			linear-gradient(
				to bottom,
				color-mix(in srgb, var(--fp-ink) 3.5%, transparent) 1px,
				transparent 1px
			);
		background-size: 96px 96px;
		mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.45) 0%, transparent 55%);
		-webkit-mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.45) 0%, transparent 55%);
	}
</style>
