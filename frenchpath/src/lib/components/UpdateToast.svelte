<!-- UpdateToast.svelte — a new app version is waiting. Non-blocking and never automatic:
     the learner chooses when to reload (SPEC invariant 6). -->
<script lang="ts">
	import InfoBanner from '$lib/components/InfoBanner.svelte';
	import * as m from '$lib/paraglide/messages';

	let { onupdate, onlater }: { onupdate: () => void; onlater: () => void } = $props();
</script>

<div
	class="fp-update-toast fixed z-20 mx-auto w-full max-w-md"
	role="status"
	aria-live="polite"
	data-testid="update-toast"
>
	<InfoBanner variant="info" class="fp-update-toast__panel">
		<p>{m.update_ready()}</p>
		<div class="mt-3 flex flex-wrap gap-2">
			<button type="button" class="btn-primary text-sm" onclick={onupdate}>
				{m.update_now()}
			</button>
			<button type="button" class="btn-secondary text-sm" onclick={onlater}>
				{m.update_later()}
			</button>
		</div>
	</InfoBanner>
</div>

<style>
	/* Automatically tracks bottom nav, left landscape rail, and safe-area insets. */
	.fp-update-toast {
		inset-inline: 0;
		bottom: calc(var(--fp-bottom-nav-h) + 0.75rem);
		padding-inline-start: calc(var(--fp-rail-w) + var(--fp-gutter-start));
		padding-inline-end: var(--fp-gutter-end);
	}
	@media (min-width: 768px) and (min-height: 501px) {
		.fp-update-toast {
			bottom: max(1.5rem, var(--fp-safe-bottom));
		}
	}
	@media (orientation: landscape) and (max-height: 500px) {
		.fp-update-toast {
			inset-inline-start: auto;
			inset-inline-end: var(--fp-gutter-end);
			bottom: max(0.75rem, var(--fp-safe-bottom));
			padding-inline: 0;
			max-width: min(22rem, calc(100% - var(--fp-rail-w) - 1.5rem));
		}
	}
	.fp-update-toast :global(.fp-update-toast__panel) {
		box-shadow: var(--fp-elevation-2);
	}
</style>
