<script lang="ts">
	import {
		lookupLexicon,
		normalizeFrenchToken,
		tokenizeFrench,
		type Lexicon
	} from '$lib/content/lexicon';
	import { viewport } from '$lib/platform/viewport.svelte';
	import { computePopoverPosition } from '$lib/platform/viewportGeometry';
	import GlossPopover from './GlossPopover.svelte';

	let {
		text,
		lexicon,
		class: className = '',
		frenchOnly = true,
		forceGlossWords = []
	}: {
		text: string;
		lexicon: Lexicon;
		class?: string;
		/** When false, render plain text (for English prompts). */
		frenchOnly?: boolean;
		/** Normalised French tokens that should always be tappable. */
		forceGlossWords?: string[];
	} = $props();

	let activeWord = $state<string | null>(null);
	let anchorRect = $state<DOMRect | null>(null);
	let triggerEl = $state<HTMLElement | null>(null);
	let popoverWrapEl = $state<HTMLElement | null>(null);
	let popoverSize = $state({ width: 288, height: 210 });

	const tokens = $derived(tokenizeFrench(text));

	const forced = $derived(
		new Set(forceGlossWords.map((w) => normalizeFrenchToken(w)).filter(Boolean))
	);

	function isGlossable(word: string): boolean {
		if (!frenchOnly) return false;
		const norm = normalizeFrenchToken(word);
		return (
			forced.has(norm) || lookupLexicon(lexicon, word) !== null || /\p{Script=Latin}/u.test(word)
		);
	}

	function openWord(word: string, el: HTMLElement) {
		activeWord = word;
		triggerEl = el;
		anchorRect = el.getBoundingClientRect();
	}

	function closePopover() {
		const prev = triggerEl;
		activeWord = null;
		anchorRect = null;
		triggerEl = null;
		prev?.focus({ preventScroll: true });
	}

	const popoverStyle = $derived.by(() => {
		if (!anchorRect || typeof window === 'undefined') return '';
		// Subscribe to viewport.revision so orientation and visualViewport shifts trigger re-clamp.
		void viewport.revision;
		const vvWidth = viewport.visualWidth || window.innerWidth;
		const vvHeight = viewport.visualHeight || window.innerHeight;
		const pos = computePopoverPosition(
			anchorRect,
			popoverSize,
			{
				width: vvWidth,
				height: vvHeight,
				offsetTop: viewport.visualOffsetTop,
				offsetLeft: viewport.visualOffsetLeft
			},
			viewport.safeInsets
		);
		return `left:${pos.left}px;top:${pos.top}px;max-width:${pos.maxWidth}px;max-height:${pos.maxHeight}px`;
	});

	const activeEntry = $derived(activeWord ? lookupLexicon(lexicon, activeWord) : null);

	$effect(() => {
		if (!activeWord || !triggerEl) return;
		const el = triggerEl;

		function measure() {
			const rect = el.getBoundingClientRect();
			const vh = viewport.visualHeight || window.innerHeight;
			if (rect.bottom < -16 || rect.top > vh + 16) {
				closePopover();
				return;
			}
			anchorRect = rect;
			if (popoverWrapEl) {
				const box = popoverWrapEl.getBoundingClientRect();
				if (box.width > 0 && box.height > 0) {
					popoverSize = { width: Math.ceil(box.width), height: Math.ceil(box.height) };
				}
			}
		}

		// Re-measure when the viewport rotates, resizes, or the soft keyboard changes visualViewport.
		void viewport.revision;
		let raf: number | null = window.requestAnimationFrame(() => {
			raf = null;
			measure();
		});
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') closePopover();
		};
		const onScroll = () => {
			if (raf !== null) return;
			raf = window.requestAnimationFrame(() => {
				raf = null;
				measure();
			});
		};
		window.addEventListener('keydown', onKey);
		window.addEventListener('scroll', onScroll, { capture: true, passive: true });
		return () => {
			if (raf !== null) window.cancelAnimationFrame(raf);
			window.removeEventListener('keydown', onKey);
			window.removeEventListener('scroll', onScroll, { capture: true });
		};
	});
</script>

<span class={className}>
	{#each tokens as token, i (i)}
		{#if token.type === 'space'}
			{token.value}
		{:else if token.type === 'punct'}
			{token.value}
		{:else if isGlossable(token.value)}
			<button
				type="button"
				class="fp-gloss-word font-inherit inline rounded px-0.5 text-inherit underline decoration-primary/50 decoration-dotted underline-offset-2 hover:bg-primary/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]"
				aria-haspopup="dialog"
				data-testid="gloss-word"
				onclick={(e) => openWord(token.value, e.currentTarget)}
			>
				{token.value}
			</button>
		{:else}
			{token.value}
		{/if}
	{/each}
</span>

{#if activeWord && anchorRect}
	<div
		class="fixed inset-0 z-40"
		role="presentation"
		onclick={closePopover}
		onkeydown={(e) => e.key === 'Escape' && closePopover()}
	></div>
	<div bind:this={popoverWrapEl} class="fixed z-50" style={popoverStyle}>
		<GlossPopover entry={activeEntry} unknownWord={activeWord} onclose={closePopover} />
	</div>
{/if}
