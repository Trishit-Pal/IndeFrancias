<!-- InfoBanner.svelte — a small bordered callout for notes/tips.
     `variant`: 'note' (caution amber) or 'info' (seine). Decorative only —
     pass `role` through for a11y semantics where the copy warrants it. -->
<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		variant = 'note',
		role = undefined,
		class: cls = '',
		'data-testid': testid = undefined,
		children
	}: {
		variant?: 'note' | 'info' | 'error';
		role?: string;
		class?: string;
		'data-testid'?: string;
		children: Snippet;
	} = $props();
</script>

<div class="fp-info-banner fp-info-banner--{variant} {cls}" {role} data-testid={testid}>
	{@render children()}
</div>

<style>
	.fp-info-banner {
		border: 1px solid;
		border-radius: var(--fp-r-md);
		padding: 0.625rem 0.875rem;
		font-size: 0.8125rem;
		line-height: 1.4;
	}
	.fp-info-banner--note {
		background: color-mix(in srgb, var(--fp-saffron) 14%, var(--fp-paper));
		border-color: color-mix(in srgb, var(--fp-saffron) 45%, transparent);
		/* The saffron/ink mix lands at 3.6:1 on the tinted ground; the text-safe cut passes AA. */
		color: var(--fp-saffron-text);
	}
	.fp-info-banner--error {
		background: color-mix(in srgb, var(--fp-error) 12%, var(--fp-paper));
		border-color: color-mix(in srgb, var(--fp-error) 40%, transparent);
		/* --fp-error is a fill (4.3:1 on this tint); the text cut passes AA. */
		color: var(--fp-error-text);
	}
	.fp-info-banner--info {
		background: color-mix(in srgb, var(--fp-seine) 12%, var(--fp-paper));
		border-color: color-mix(in srgb, var(--fp-seine) 40%, transparent);
		color: color-mix(in srgb, var(--fp-seine) 72%, var(--fp-ink));
	}
</style>
