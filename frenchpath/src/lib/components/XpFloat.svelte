<script lang="ts">
	import { onMount } from 'svelte';

	let { amount, active = true }: { amount: number; active?: boolean } = $props();
	let visible = $state(true);

	onMount(() => {
		const t = setTimeout(() => (visible = false), 1800);
		return () => clearTimeout(t);
	});
</script>

{#if active && visible && amount > 0}
	<p
		class="fp-confetti-lite pointer-events-none fixed top-[clamp(3.5rem,28dvh,16rem)] left-1/2 z-50 max-w-[calc(100%-2rem)] -translate-x-1/2 text-center text-2xl font-bold text-saffron-text"
		style="text-shadow: 0 0 16px color-mix(in srgb, var(--fp-saffron) 55%, transparent)"
		role="status"
		data-testid="xp-float"
	>
		+{amount} XP
	</p>
{/if}
