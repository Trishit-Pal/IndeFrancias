<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Unit } from '$lib/content/schema';
	import type { Lexicon } from '$lib/content/lexicon';
	import type { NativeLanguage } from '$lib/db/schema';
	import { getGloss, getBridgeCopy } from '$lib/content/gloss';
	import { tipForUnit } from '$lib/profile/frenchTips';
	import CoachTip from '$lib/components/CoachTip.svelte';
	import GlossMarkdown from '$lib/components/GlossMarkdown.svelte';
	import GlossText from '$lib/components/GlossText.svelte';
	import RecordCompare from '$lib/audio/RecordCompare.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import * as m from '$lib/paraglide/messages';

	const COMPACT_VOCAB_LIMIT = 8;

	let {
		unit,
		lexicon,
		nativeLanguage,
		showFrenchTips,
		totalExercises,
		onStart
	}: {
		unit: Unit;
		lexicon: Lexicon;
		nativeLanguage: NativeLanguage;
		showFrenchTips: boolean;
		totalExercises: number;
		onStart: () => void;
	} = $props();

	let vocabExpanded = $state(false);

	const visibleCards = $derived(
		vocabExpanded || unit.cards.length <= COMPACT_VOCAB_LIMIT
			? unit.cards
			: unit.cards.slice(0, COMPACT_VOCAB_LIMIT)
	);
	const bridgeCopy = $derived(unit.bridge ? getBridgeCopy(unit.bridge, nativeLanguage) : null);
</script>

<a class="inline-flex min-h-11 items-center text-sm text-muted hover:underline" href={resolve('/')}>
	{m.common_home()}
</a>
<span class="fp-skill-chip ml-2 rounded-full px-2 py-0.5 text-xs font-semibold uppercase">
	{unit.cefrLevel}
</span>
<h1 class="mt-2 text-2xl font-bold text-foreground md:text-3xl">{unit.title}</h1>
<p class="mt-2 text-muted">{unit.objective}</p>

{#if showFrenchTips}
	<div class="mt-4">
		<CoachTip tip={tipForUnit(unit.order)} />
	</div>
{/if}

{#if unit.bridge && bridgeCopy}
	<section
		class="mt-5 rounded-xl border p-4 text-foreground"
		style="border-color: color-mix(in srgb, var(--fp-saffron) 45%, var(--fp-paper)); background: color-mix(in srgb, var(--fp-saffron) 12%, var(--fp-paper));"
	>
		<h2 class="flex items-center gap-2 font-semibold">
			<Icon name="bridge" size={18} />
			{bridgeCopy.title}
		</h2>
		<p class="mt-1 text-sm">
			<GlossMarkdown text={bridgeCopy.body} {lexicon} />
		</p>
	</section>
{/if}

{#if unit.cards.length}
	<section class="mt-5">
		<div class="mb-2 flex items-baseline justify-between gap-2">
			<h2 class="fp-eyebrow text-muted">{m.lesson_new_words()}</h2>
			<span class="fp-figure text-xs text-muted">{unit.cards.length}</span>
		</div>
		<ul class="grid gap-2 {unit.cards.length > 6 ? 'md:grid-cols-2' : ''}">
			{#each visibleCards as card (card.id)}
				{@const gloss = getGloss(card, nativeLanguage)}
				<li
					class="surface-card fp-slide-in flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
				>
					<div class="min-w-0 flex-1">
						<p class="font-medium text-foreground">
							<GlossText text={card.french} {lexicon} class="inline" />
							{#if card.gender !== 'none'}
								<span class="text-xs text-muted">
									({card.gender === 'masculine'
										? m.review_gender_masculine()
										: m.review_gender_feminine()})
								</span>
							{/if}
						</p>
						<p class="text-sm text-muted">
							{gloss.primary}{#if gloss.secondary}
								· {gloss.secondary}{/if}
						</p>
					</div>
					<RecordCompare text={card.french} label={card.french} />
				</li>
			{/each}
		</ul>
		{#if unit.cards.length > COMPACT_VOCAB_LIMIT}
			<button
				type="button"
				class="btn-secondary mt-3 w-full text-sm"
				data-testid="vocab-toggle"
				aria-expanded={vocabExpanded}
				onclick={() => (vocabExpanded = !vocabExpanded)}
			>
				{vocabExpanded
					? m.lesson_show_fewer_words()
					: m.lesson_show_all_words({ count: unit.cards.length })}
			</button>
		{/if}
	</section>
{/if}

<div class="fp-lesson-start-sticky sticky z-10 mt-6">
	<button
		type="button"
		class="btn-primary w-full shadow-md"
		data-testid="start-lesson"
		onclick={onStart}
	>
		{m.lesson_start({ count: totalExercises })}
	</button>
</div>

<style>
	.fp-lesson-start-sticky {
		bottom: max(1rem, var(--fp-safe-bottom));
	}
	@media (orientation: landscape) and (max-height: 500px) {
		.fp-lesson-start-sticky {
			position: static;
		}
	}
</style>
