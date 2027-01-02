<!-- ShortcutHelpPopover.svelte — fine-pointer keyboard shortcut legend in desktop header.
     Hidden on coarse-pointer touchscreens so phones and tablets stay uncluttered. -->
<script lang="ts">
	import Modal from '$lib/components/Modal.svelte';
	import { isShortcutKey } from '$lib/utils/digitKey';
	import * as m from '$lib/paraglide/messages';

	let open = $state(false);

	function onKeydown(event: KeyboardEvent) {
		if (!isShortcutKey(event, '?')) return;
		if (
			typeof window !== 'undefined' &&
			window.matchMedia?.('(pointer: coarse)').matches &&
			!window.matchMedia?.('(hover: hover)').matches
		) {
			return;
		}
		event.preventDefault();
		open = !open;
	}
</script>

<svelte:window onkeydown={onKeydown} />

<button
	type="button"
	class="fp-shortcut-trigger fp-figure"
	aria-label={m.shortcuts_trigger_label()}
	aria-expanded={open}
	title={m.shortcuts_trigger_label()}
	data-testid="shortcut-help-trigger"
	onclick={() => (open = true)}
>
	?
</button>

<Modal
	{open}
	labelledby="shortcuts-modal-title"
	testid="shortcuts-modal"
	onClose={() => (open = false)}
>
	<h2 id="shortcuts-modal-title" class="fp-serif text-lg font-semibold text-foreground">
		{m.shortcuts_title()}
	</h2>
	<dl class="mt-4 space-y-2.5 text-sm">
		<div class="flex items-center justify-between gap-4 border-b border-border pb-2">
			<dt class="text-muted">{m.shortcuts_choose_grade()}</dt>
			<dd class="shrink-0"><kbd class="fp-shortcut-kbd fp-figure">1–4</kbd></dd>
		</div>
		<div class="flex items-center justify-between gap-4 border-b border-border pb-2">
			<dt class="text-muted">{m.shortcuts_submit_next()}</dt>
			<dd class="shrink-0"><kbd class="fp-shortcut-kbd fp-figure">Enter</kbd></dd>
		</div>
		<div class="flex items-center justify-between gap-4 border-b border-border pb-2">
			<dt class="text-muted">{m.shortcuts_replay_audio()}</dt>
			<dd class="shrink-0"><kbd class="fp-shortcut-kbd fp-figure">R</kbd></dd>
		</div>
		<div class="flex items-center justify-between gap-4 border-b border-border pb-2">
			<dt class="text-muted">{m.shortcuts_search_lexicon()}</dt>
			<dd class="shrink-0"><kbd class="fp-shortcut-kbd fp-figure">/</kbd></dd>
		</div>
		<div class="flex items-center justify-between gap-4">
			<dt class="text-muted">{m.shortcuts_exit_close()}</dt>
			<dd class="shrink-0"><kbd class="fp-shortcut-kbd fp-figure">Esc</kbd></dd>
		</div>
	</dl>
	<div class="mt-5 flex justify-end">
		<button
			type="button"
			class="btn-secondary text-sm"
			data-testid="shortcuts-close"
			onclick={() => (open = false)}
		>
			{m.shortcuts_close()}
		</button>
	</div>
</Modal>

<style>
	.fp-shortcut-trigger {
		display: none;
		align-items: center;
		justify-content: center;
		min-width: 2.75rem;
		min-height: 2.75rem;
		border: 1px solid var(--fp-border);
		border-radius: var(--fp-r-md);
		background: var(--fp-paper);
		color: var(--fp-muted);
		font-size: 0.875rem;
		font-weight: 600;
		cursor: pointer;
		touch-action: manipulation;
		transition:
			border-color 0.15s ease,
			color 0.15s ease,
			background-color 0.15s ease;
	}
	@media (hover: hover) and (pointer: fine) {
		.fp-shortcut-trigger {
			display: inline-flex;
		}
		.fp-shortcut-trigger:hover {
			border-color: var(--fp-jaipur);
			background: var(--fp-cream);
			color: var(--fp-ink);
		}
	}
	.fp-shortcut-trigger:focus-visible {
		outline: 2px solid var(--fp-ink);
		outline-offset: 2px;
	}
	.fp-shortcut-kbd {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 2rem;
		padding: 0.15rem 0.45rem;
		border: 1px solid var(--fp-border);
		border-radius: 6px;
		background: var(--fp-cream);
		color: var(--fp-ink);
		font-size: 0.75rem;
		font-weight: 600;
	}
</style>
