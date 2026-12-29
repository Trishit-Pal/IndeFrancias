<script lang="ts">
	import type { LexiconEntry } from '$lib/content/lexiconIndex';
	import type { MemoryStage } from '$lib/gamification/learningAnalytics';
	import Icon from '$lib/components/Icon.svelte';
	import * as m from '$lib/paraglide/messages';

	let {
		entry,
		canSpeak,
		speaking,
		onPlay
	}: {
		entry: LexiconEntry;
		canSpeak: boolean;
		speaking: boolean;
		onPlay: (entry: LexiconEntry) => void;
	} = $props();

	function stageLabel(stage: MemoryStage): string {
		if (stage === 'mature') return m.progress_memory_mature();
		if (stage === 'young') return m.progress_memory_young();
		if (stage === 'learning') return m.progress_memory_learning();
		return m.progress_memory_new();
	}

	function stageClass(stage: MemoryStage): string {
		if (stage === 'mature') return 'bg-sage/15 text-sage-text border-sage/30';
		if (stage === 'young') return 'bg-primary/10 text-primary border-primary/25';
		if (stage === 'learning') return 'bg-saffron/15 text-saffron-text border-saffron/30';
		return 'bg-subtle text-muted border-border';
	}
</script>

<li class="surface-card flex flex-col justify-between gap-2.5 p-4" data-testid="lexicon-entry">
	<div class="flex items-start justify-between gap-3">
		<div class="min-w-0">
			<div class="flex flex-wrap items-baseline gap-2">
				<span class="fp-serif text-lg font-semibold text-foreground" lang="fr">
					{entry.french}
				</span>
				{#if entry.gender !== 'none'}
					<span
						class="rounded-full px-2 py-0.5 text-xs font-semibold {entry.gender === 'masculine'
							? 'bg-primary/10 text-primary'
							: 'bg-terracotta/12 text-terracotta-text'}"
						data-testid="lexicon-gender"
					>
						{entry.gender === 'masculine'
							? m.review_gender_masculine()
							: m.review_gender_feminine()}
					</span>
				{/if}
				{#if entry.ipa}
					<span class="fp-figure text-xs text-muted">{entry.ipa}</span>
				{/if}
			</div>
			<p class="mt-1 text-sm font-medium text-foreground">{entry.nativeGloss}</p>
			{#if entry.englishGloss !== entry.nativeGloss}
				<p class="text-xs text-muted">{entry.englishGloss}</p>
			{/if}
		</div>

		{#if canSpeak}
			<button
				type="button"
				class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-subtle text-foreground transition hover:border-primary/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)] {speaking
					? 'fp-tts-pulse'
					: ''}"
				aria-label={m.audio_listen_to({ text: entry.french })}
				onclick={() => onPlay(entry)}
			>
				<Icon name="speaker" size={16} />
			</button>
		{/if}
	</div>

	{#if entry.exampleFrench}
		<div class="fp-hairline pt-2.5 text-sm">
			<p class="fp-quote-fr text-foreground" lang="fr">{entry.exampleFrench}</p>
			{#if entry.exampleGloss}
				<p class="mt-0.5 text-xs text-muted">{entry.exampleGloss}</p>
			{/if}
		</div>
	{/if}

	<div class="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
		<span class="fp-figure text-xs font-semibold text-muted">
			{entry.cefrLevel} · {entry.unitTitle}
		</span>
		{#if entry.stage}
			<span class="rounded-full border px-2 py-0.5 text-xs font-semibold {stageClass(entry.stage)}">
				{stageLabel(entry.stage)}
			</span>
		{/if}
	</div>
</li>
