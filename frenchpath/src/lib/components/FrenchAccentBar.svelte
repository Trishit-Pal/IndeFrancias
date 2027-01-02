<script lang="ts">
	import { tick } from 'svelte';
	import { ACCENT_CHARS, accentCase, insertAtSelection } from '$lib/utils/accentInsert';
	import * as m from '$lib/paraglide/messages';

	let {
		input,
		value,
		disabled = false,
		onValue
	}: {
		input: HTMLInputElement | HTMLTextAreaElement | null;
		value: string;
		disabled?: boolean;
		onValue: (next: string) => void;
	} = $props();

	let upper = $state(false);

	async function insert(rawChar: string) {
		if (disabled) return;
		const char = accentCase(rawChar, upper);
		const start = input?.selectionStart ?? null;
		const end = input?.selectionEnd ?? null;
		const { text, caret } = insertAtSelection(value, start, end, char);
		onValue(text);
		await tick();
		if (input) {
			input.focus({ preventScroll: true });
			try {
				input.setSelectionRange(caret, caret);
			} catch {
				// Input types that disallow selection ranges stay focused at end.
			}
		}
	}
</script>

<div
	class="fp-accent-bar flex flex-wrap items-center gap-2"
	role="group"
	aria-label={m.accent_bar_label()}
	data-testid="french-accent-bar"
>
	<button
		type="button"
		class="fp-accent-key min-h-11 min-w-11 shrink-0 rounded-[12px] border px-2.5 text-xs font-semibold whitespace-nowrap transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)] {upper
			? 'border-primary bg-primary text-primary-foreground'
			: 'border-border bg-subtle text-muted hover:border-primary hover:text-foreground'}"
		{disabled}
		aria-pressed={upper}
		aria-label={m.accent_bar_capitals()}
		title={m.accent_bar_capitals()}
		data-testid="accent-shift"
		onpointerdown={(e) => e.preventDefault()}
		onclick={() => (upper = !upper)}
	>
		⇧
	</button>
	{#each ACCENT_CHARS as ch (ch)}
		{@const shown = accentCase(ch, upper)}
		<button
			type="button"
			class="fp-accent-key min-h-11 min-w-11 shrink-0 rounded-[12px] border border-border bg-card px-2.5 text-base font-medium whitespace-nowrap text-foreground transition hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]"
			{disabled}
			data-testid="accent-key"
			onpointerdown={(e) => e.preventDefault()}
			onclick={() => void insert(ch)}
		>
			{shown}
		</button>
	{/each}
</div>

<style>
	@media (pointer: coarse) {
		.fp-accent-key {
			min-height: 3rem;
			min-width: 3rem;
			scroll-snap-align: start;
		}
	}
	/* Short landscape phones and open mobile soft keyboards: single-row scrollable accessory strip
	   keeps the input and Check button visible without wrapping into multiple tall rows. */
	@media (orientation: landscape) and (max-height: 500px) {
		.fp-accent-bar {
			flex-wrap: nowrap;
			overflow-x: auto;
			scroll-snap-type: x proximity;
			padding-bottom: 4px;
			scrollbar-width: thin;
		}
	}
	:global(html.fp-keyboard-open) .fp-accent-bar {
		flex-wrap: nowrap;
		overflow-x: auto;
		scroll-snap-type: x proximity;
		padding-bottom: 4px;
		scrollbar-width: thin;
	}
</style>
