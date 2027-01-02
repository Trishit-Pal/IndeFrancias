<script lang="ts">
	import type { Card } from '$lib/content/schema';
	import type { DifficultyTier, NativeLanguage } from '$lib/db/schema';
	import type { Lexicon } from '$lib/content/lexicon';
	import type { ReviewGrade } from '$lib/srs/fsrs';
	import { getGloss } from '$lib/content/gloss';
	import { speakFrench } from '$lib/audio/tts';
	import { isShortcutKey } from '$lib/utils/digitKey';
	import GlossText from '$lib/components/GlossText.svelte';
	import IconButton from '$lib/components/IconButton.svelte';
	import * as m from '$lib/paraglide/messages';

	let {
		content,
		lexicon,
		nativeLanguage,
		difficultyTier,
		canSpeak,
		revealed,
		grading,
		grades,
		flipIntervals,
		gradeGroup = $bindable(),
		onReveal,
		onGrade
	}: {
		content: Card;
		lexicon: Lexicon;
		nativeLanguage: NativeLanguage;
		difficultyTier: DifficultyTier;
		canSpeak: boolean;
		revealed: boolean;
		grading: boolean;
		grades: readonly { grade: ReviewGrade; label: () => string }[];
		flipIntervals: Record<ReviewGrade, string> | null;
		gradeGroup?: HTMLElement;
		onReveal: () => void;
		onGrade: (grade: ReviewGrade) => void;
	} = $props();

	const gloss = $derived(getGloss(content, nativeLanguage));

	function onWindowKeydown(event: KeyboardEvent) {
		if (!canSpeak) return;
		if (difficultyTier === 'hard' && !revealed) return;
		if (isShortcutKey(event, 'r')) {
			event.preventDefault();
			speakFrench(content.french);
		}
	}
</script>

<svelte:window onkeydown={onWindowKeydown} />

<div class="fp-flip-card mt-4">
	<div class="fp-flip-inner" class:fp-flipped={revealed}>
		<!-- inert: the face that isn't showing is out of the tab order and the a11y tree. -->
		<section
			class="fp-flip-front surface-card flex flex-col justify-center p-5 text-center shadow-sm sm:p-6"
			inert={revealed}
		>
			{#if difficultyTier === 'hard' && !revealed}
				<p class="text-3xl font-bold text-muted" data-testid="hard-prompt">
					{m.review_hard_prompt()}
				</p>
			{:else}
				<div class="flex flex-wrap items-center justify-center gap-2">
					<h2 class="fp-display-lg text-balance text-foreground">
						<GlossText text={content.french} {lexicon} />
					</h2>
					{#if canSpeak}
						<IconButton
							icon="speaker"
							label={m.audio_listen_to({ text: content.french })}
							onclick={() => speakFrench(content.french)}
						/>
					{/if}
				</div>
				{#if content.gender !== 'none'}
					<p class="mt-1 text-xs text-muted">
						{content.gender === 'masculine'
							? m.review_gender_masculine()
							: m.review_gender_feminine()}
					</p>
				{/if}
			{/if}

			{#if difficultyTier === 'easy' && !revealed}
				<p class="mt-3 text-sm text-muted" data-testid="easy-gloss-hint">{gloss.primary}</p>
			{/if}
		</section>

		<section
			class="fp-flip-back surface-card flex flex-col justify-center p-5 text-center shadow-sm sm:p-6"
			data-testid="card-back"
			inert={!revealed}
		>
			<div class="flex flex-wrap items-center justify-center gap-2">
				<p class="fp-display-lg text-balance text-foreground">
					<GlossText text={content.french} {lexicon} />
				</p>
				{#if canSpeak}
					<IconButton
						icon="speaker"
						label={m.audio_play()}
						onclick={() => speakFrench(content.french)}
					/>
				{/if}
			</div>
			{#if content.gender !== 'none'}
				<p class="mt-1 text-xs text-muted">
					{content.gender === 'masculine'
						? m.review_gender_masculine()
						: m.review_gender_feminine()}
				</p>
			{/if}
			<div class="mt-4 border-t border-border pt-4 text-left">
				<p
					class="break-words text-foreground"
					style="font-family: var(--fp-font-hindi); color: var(--fp-saffron-text)"
				>
					{gloss.primary}
				</p>
				{#if gloss.secondary}
					<p class="break-words text-muted">{gloss.secondary}</p>
				{/if}
				{#if content.example}
					<p class="fp-quote-fr mt-3 text-sm break-words text-muted" lang="fr">
						“{content.example.french}”
					</p>
				{/if}
			</div>
		</section>
	</div>
</div>

{#if revealed}
	<div class="fp-study-actions">
		<div
			bind:this={gradeGroup}
			class="grid grid-cols-2 gap-2 {grades.length > 2 ? 'min-[480px]:grid-cols-4' : ''}"
			role="group"
			aria-label={m.review_grade_prompt()}
			tabindex="-1"
			data-testid="grade-buttons"
		>
			{#each grades as g, i (g.grade)}
				<button
					type="button"
					class="fp-grade-btn fp-grade-btn--{g.grade} min-w-0"
					data-grade={g.grade}
					aria-keyshortcuts={String(i + 1)}
					disabled={grading}
					onclick={() => onGrade(g.grade)}
				>
					<kbd class="fp-key-hint" aria-hidden="true">{i + 1}</kbd>{g.label()}
					{#if flipIntervals}
						<span class="fp-grade-interval" data-testid="grade-interval">
							{flipIntervals[g.grade]}
						</span>
					{/if}
				</button>
			{/each}
		</div>
	</div>
{:else}
	<div class="fp-study-actions">
		<button type="button" class="btn-primary w-full" data-testid="reveal" onclick={onReveal}>
			{m.review_show_answer()}
		</button>
	</div>
{/if}
