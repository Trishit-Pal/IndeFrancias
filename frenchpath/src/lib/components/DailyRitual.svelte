<!-- DailyRitual.svelte — Time-of-day background + greeting -->
<!-- Usage: <DailyRitual {ritual} {learnerName} /> -->
<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import * as m from '$lib/paraglide/messages';
	type Ritual = 'morning' | 'afternoon' | 'evening';

	let { ritual, learnerName = '' }: { ritual?: Ritual; learnerName?: string } = $props();

	const activeRitual = $derived.by<Ritual>(() => {
		if (ritual) return ritual;
		const h = new Date().getHours();
		if (h < 12) return 'morning';
		if (h < 18) return 'afternoon';
		return 'evening';
	});

	// Backgrounds live in the scoped CSS below (keyed by data-ritual) so each
	// gets a designed dark-theme variant instead of one hardcoded gradient.
	// The French label stays French (it is the target language); the native-language
	// line is a message so each locale reads its own.
	const rituals = {
		morning: {
			labelFr: 'Café du matin',
			label: m.ritual_morning,
			icon: 'sun',
			color: 'var(--fp-terracotta)'
		},
		afternoon: {
			labelFr: 'Pique-nique',
			label: m.ritual_afternoon,
			icon: 'sun',
			color: 'var(--fp-sage)'
		},
		evening: {
			labelFr: 'Bistro du soir',
			label: m.ritual_evening,
			icon: 'moon',
			color: 'var(--fp-saffron)'
		}
	} as const;

	const r = $derived(rituals[activeRitual]);
	const isEvening = $derived(activeRitual === 'evening');
</script>

<div class="fp-daily-ritual" data-ritual={activeRitual}>
	<div class="fp-ritual-label" style="color:{r.color}">
		<span class="fp-ritual-icon" aria-hidden="true"><Icon name={r.icon} size={20} /></span>
		<span class="fp-ritual-fr" class:fp-ritual-fr--light={isEvening}>{r.labelFr}</span>
		<span class="fp-ritual-hi" class:fp-ritual-hi--light={isEvening}>{r.label()}</span>
	</div>
	{#if learnerName}
		<p class="fp-ritual-greeting" class:fp-ritual-greeting--light={isEvening}>
			Bonjour, {learnerName}
		</p>
	{/if}
</div>

<style>
	.fp-daily-ritual {
		border: 1px solid var(--fp-border);
		border-radius: var(--fp-r-xl);
		padding: 18px 20px;
		box-shadow: var(--fp-shadow-card);
		transition: background 0.6s ease;
	}
	/* Light: sunlit Mediterranean stoneware washes. Dark: warm espresso dusk tones. */
	.fp-daily-ritual[data-ritual='morning'] {
		background: linear-gradient(180deg, #f7e6cf 0%, #f3e4d0 50%, #efe9de 100%);
	}
	:global(.dark) .fp-daily-ritual[data-ritual='morning'] {
		background: linear-gradient(180deg, #2e221b 0%, #261d18 50%, #1d1916 100%);
	}
	.fp-daily-ritual[data-ritual='afternoon'] {
		background: linear-gradient(180deg, #e4eedf 0%, #eaece0 50%, #efe9de 100%);
	}
	:global(.dark) .fp-daily-ritual[data-ritual='afternoon'] {
		background: linear-gradient(180deg, #1e2820 0%, #1f241f 50%, #1d1916 100%);
	}
	.fp-daily-ritual[data-ritual='evening'] {
		background: linear-gradient(180deg, #382822 0%, #4f3529 55%, #634031 100%);
	}
	:global(.dark) .fp-daily-ritual[data-ritual='evening'] {
		background: linear-gradient(180deg, #221915 0%, #33241d 55%, #422d23 100%);
	}
	.fp-ritual-label {
		display: flex;
		align-items: baseline;
		gap: 8px;
		flex-wrap: wrap;
	}
	.fp-ritual-fr {
		font-family: var(--fp-font-display);
		font-style: italic;
		font-size: clamp(22px, 3vw, 34px);
		line-height: 1.05;
		color: var(--fp-ink);
	}
	/* The evening gradient is dark in BOTH themes, so light-theme espresso ink
	   is unreadable on it. --fp-ivory is theme-fixed; contrast.spec.ts guards it. */
	.fp-ritual-fr--light {
		color: var(--fp-ivory);
	}
	.fp-ritual-hi {
		font-family: var(--fp-font-hindi);
		font-size: 16px;
		color: var(--fp-muted);
	}
	.fp-ritual-hi--light {
		color: color-mix(in srgb, var(--fp-ivory) 82%, transparent);
	}
	.fp-ritual-greeting {
		font-family: var(--fp-font-ui);
		font-size: 14px;
		color: var(--fp-ink-soft);
		margin: 6px 0 0;
	}
	.fp-ritual-greeting--light {
		color: color-mix(in srgb, var(--fp-ivory) 86%, transparent);
	}
</style>
