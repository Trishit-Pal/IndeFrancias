<!-- JourneySky.svelte — calm sunlit Mediterranean linen wash backdrop. -->
<!-- Purely decorative: a warm terracotta-apricot glow fading into pure  -->
<!-- linen canvas and soft coastal mist.                                 -->
<div class="fp-sky" aria-hidden="true"></div>

<style>
	.fp-sky {
		position: fixed;
		z-index: -1;
		inset: 0;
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
</style>
