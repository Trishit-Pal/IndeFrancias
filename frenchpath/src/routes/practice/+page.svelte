<script lang="ts">
	import { onMount } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		buildMistakeRetryDeck,
		buildQuickDrillDeck,
		loadPracticeSnapshot,
		type MistakeRetryItem,
		type PracticeSnapshot,
		type QuickDrillItem
	} from '$lib/practice/practiceSnapshot';
	import QuickDrillStage from '$lib/practice/QuickDrillStage.svelte';
	import MistakeInboxStage from '$lib/practice/MistakeInboxStage.svelte';
	import { shellChrome } from '$lib/shell/chrome.svelte';
	import type { ReviewGrade } from '$lib/srs/fsrs';
	import { stopSpeaking } from '$lib/audio/tts';
	import Icon from '$lib/components/Icon.svelte';
	import InfoBanner from '$lib/components/InfoBanner.svelte';
	import { logDevError } from '$lib/platform/logger';
	import * as m from '$lib/paraglide/messages';

	type StageMode = 'hub' | 'starting' | 'drill-active' | 'drill-done' | 'mistakes-active';

	let loading = $state(true);
	let loadError = $state(false);
	let snapshot = $state<PracticeSnapshot>({
		learnedCards: 0,
		totalWords: 0,
		learnedPct: 0,
		nativeLanguage: 'hi',
		difficultyTier: 'regular',
		trickyPool: [],
		activeMistakes: []
	});

	let searchQuery = $state('');
	let mode = $state<StageMode>('hub');

	let drillQueue = $state<QuickDrillItem[]>([]);
	let drillIndex = $state(0);
	let drillRevealed = $state(false);
	let drillTotalUnique = $state(0);
	let drillFirstPassRecalled = $state(0);
	const drillRequeued = new SvelteSet<string>();

	let mistakeDeck = $state<MistakeRetryItem[]>([]);

	const lexiconHref = $derived(
		snapshot.learnedCards === 0 ? `${resolve('/lexicon')}?scope=all&level=A1` : resolve('/lexicon')
	);
	const mistakeCount = $derived(snapshot.activeMistakes.length);

	// Protect active drills from mid-session chrome distraction and SW reload prompts.
	$effect(() => {
		const active = mode === 'drill-active' || mode === 'mistakes-active';
		shellChrome.hideNav = active;
		shellChrome.holdUpdateForActiveDrill = active;
		return () => {
			shellChrome.hideNav = false;
			shellChrome.holdUpdateForActiveDrill = false;
			stopSpeaking();
		};
	});

	async function refreshSnapshot() {
		loading = true;
		loadError = false;
		try {
			snapshot = await loadPracticeSnapshot();
		} catch (error) {
			logDevError('practice', 'snapshot load failed', error);
			loadError = true;
		} finally {
			loading = false;
		}
	}

	async function startQuickDrill() {
		if (mode === 'starting') return;
		mode = 'starting';
		loadError = false;
		try {
			const deck = await buildQuickDrillDeck(snapshot.trickyPool, snapshot.nativeLanguage);
			drillQueue = deck.items;
			drillIndex = 0;
			drillRevealed = false;
			drillTotalUnique = deck.items.length;
			drillFirstPassRecalled = 0;
			drillRequeued.clear();
			mode = deck.items.length > 0 ? 'drill-active' : 'hub';
		} catch (error) {
			logDevError('practice', 'quick drill load failed', error);
			mode = 'hub';
			loadError = true;
		}
	}

	async function startMistakeRetry() {
		if (mode === 'starting' || mistakeCount === 0) return;
		mode = 'starting';
		loadError = false;
		try {
			const items = await buildMistakeRetryDeck(snapshot.activeMistakes, snapshot.nativeLanguage);
			mistakeDeck = items;
			mode = items.length > 0 ? 'mistakes-active' : 'hub';
		} catch (error) {
			logDevError('practice', 'mistake retry load failed', error);
			mode = 'hub';
			loadError = true;
		}
	}

	function gradeDrillCard(grade: ReviewGrade) {
		const item = drillQueue[drillIndex];
		if (!item || !drillRevealed) return;
		stopSpeaking();

		if (grade === 'good') {
			if (!drillRequeued.has(item.key)) drillFirstPassRecalled += 1;
		} else if (!drillRequeued.has(item.key)) {
			drillRequeued.add(item.key);
			drillQueue = [...drillQueue, item];
		}

		if (drillIndex + 1 < drillQueue.length) {
			drillIndex += 1;
			drillRevealed = false;
		} else {
			mode = 'drill-done';
		}
	}

	function returnToHub(shouldRefresh = false) {
		stopSpeaking();
		mode = 'hub';
		drillRevealed = false;
		mistakeDeck = [];
		if (shouldRefresh) void refreshSnapshot();
	}

	async function submitLexiconSearch(event: SubmitEvent) {
		event.preventDefault();
		const q = searchQuery.trim();
		const target = q ? `${resolve('/lexicon')}?scope=all&q=${encodeURIComponent(q)}` : lexiconHref;
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- base path comes from resolve('/lexicon')
		await goto(target);
	}

	onMount(() => {
		void refreshSnapshot();
	});
</script>

<svelte:head><title>{m.practice_title()} · FrenchPath</title></svelte:head>

{#if mode === 'drill-active' || mode === 'drill-done'}
	<QuickDrillStage
		phase={mode === 'drill-active' ? 'active' : 'done'}
		queue={drillQueue}
		index={drillIndex}
		revealed={drillRevealed}
		totalUnique={drillTotalUnique}
		firstPassRecalled={drillFirstPassRecalled}
		nativeLanguage={snapshot.nativeLanguage}
		difficultyTier={snapshot.difficultyTier}
		onReveal={() => {
			drillRevealed = true;
		}}
		onGrade={gradeDrillCard}
		onRestart={startQuickDrill}
		onExit={() => returnToHub(false)}
	/>
{:else if mode === 'mistakes-active' && mistakeDeck.length > 0}
	<MistakeInboxStage
		items={mistakeDeck}
		nativeLanguage={snapshot.nativeLanguage}
		onExit={() => returnToHub(true)}
	/>
{:else}
	<main class="page-shell space-y-6" data-testid="practice-page">
		<header class="space-y-1.5">
			<h1 class="fp-display-lg text-balance text-foreground">{m.practice_title()}</h1>
			<p class="max-w-2xl text-sm text-muted">{m.practice_subtitle()}</p>
		</header>

		{#if loadError}
			<InfoBanner variant="error" role="alert">
				<p>{m.practice_load_error()}</p>
				<button
					type="button"
					class="btn-secondary mt-3 text-sm"
					onclick={() => void refreshSnapshot()}
				>
					{m.common_retry()}
				</button>
			</InfoBanner>
		{/if}

		{#if loading}
			<div class="space-y-6" aria-busy="true" aria-label={m.common_loading()}>
				<div class="surface-card space-y-3 p-6">
					<div class="fp-skeleton h-6 w-52"></div>
					<div class="fp-skeleton h-4 w-full max-w-lg"></div>
					<div class="fp-skeleton mt-2 h-11 w-44"></div>
				</div>
				<div class="surface-card space-y-3 p-6">
					<div class="fp-skeleton h-6 w-48"></div>
					<div class="fp-skeleton h-4 w-full max-w-md"></div>
					<div class="fp-skeleton mt-2 h-11 w-full max-w-lg"></div>
				</div>
			</div>
		{:else}
			<div class="fp-practice-bento grid grid-cols-1 gap-5 md:grid-cols-2">
				<section
					class="surface-card flex flex-col justify-between space-y-4 p-6"
					aria-labelledby="practice-mistakes-heading"
					data-testid="practice-mistake-inbox"
				>
					<div class="flex flex-wrap items-start justify-between gap-3">
						<div class="min-w-0 space-y-1.5">
							<h2
								id="practice-mistakes-heading"
								class="fp-serif text-xl font-semibold text-foreground"
							>
								{m.practice_mistakes_title()}
							</h2>
							<p class="fp-practice-desc max-w-prose text-sm leading-relaxed">
								{mistakeCount > 0 ? m.practice_mistakes_desc() : m.practice_mistakes_empty()}
							</p>
						</div>
						{#if mistakeCount > 0}
							<span
								class="fp-practice-badge fp-figure shrink-0"
								data-testid="practice-mistake-count"
							>
								{mistakeCount === 1
									? m.practice_mistakes_count_one()
									: m.practice_mistakes_count_other({ count: String(mistakeCount) })}
							</span>
						{/if}
					</div>

					{#if mistakeCount > 0}
						<div class="flex flex-wrap items-center gap-3 pt-1">
							<button
								type="button"
								class="btn-primary gap-2"
								disabled={mode === 'starting'}
								aria-busy={mode === 'starting'}
								onclick={() => void startMistakeRetry()}
								data-testid="practice-start-mistakes"
							>
								<Icon name="practice" size={16} />
								<span>{m.practice_mistakes_cta()}</span>
							</button>
						</div>
					{/if}
				</section>

				<section
					class="surface-card flex flex-col justify-between space-y-4 p-6"
					aria-labelledby="practice-drill-heading"
					data-testid="practice-quick-drill"
				>
					<div class="flex flex-wrap items-start justify-between gap-3">
						<div class="min-w-0 space-y-1.5">
							<h2
								id="practice-drill-heading"
								class="fp-serif text-xl font-semibold text-foreground"
							>
								{m.practice_drill_title()}
							</h2>
							<p class="fp-practice-desc max-w-prose text-sm leading-relaxed">
								{snapshot.learnedCards > 0
									? m.practice_drill_desc_learned()
									: m.practice_drill_desc_starter()}
							</p>
						</div>
						<span class="fp-practice-badge shrink-0">{m.practice_drill_badge()}</span>
					</div>

					<div class="flex flex-wrap items-center gap-3 pt-1">
						<button
							type="button"
							class="btn-primary gap-2"
							disabled={mode === 'starting'}
							aria-busy={mode === 'starting'}
							onclick={() => void startQuickDrill()}
							data-testid="practice-start-drill"
						>
							<Icon name="play" size={16} />
							<span>
								{snapshot.learnedCards > 0
									? m.practice_drill_cta_learned()
									: m.practice_drill_cta_starter()}
							</span>
						</button>
					</div>
				</section>
			</div>

			<section
				class="surface-card space-y-4 p-6"
				aria-labelledby="practice-lexicon-heading"
				data-testid="practice-studio-lexicon"
			>
				<div class="flex flex-wrap items-baseline justify-between gap-2">
					<h2 id="practice-lexicon-heading" class="fp-serif text-xl font-semibold text-foreground">
						{m.lexicon_title()}
					</h2>
					<span class="fp-figure text-xs font-medium text-muted" data-testid="practice-word-count">
						{#if snapshot.learnedCards > 0}
							{m.practice_stat_learned({
								learned: String(snapshot.learnedCards),
								total: String(snapshot.totalWords)
							})}
						{:else}
							{m.practice_lexicon_day1_summary({ total: String(snapshot.totalWords) })}
						{/if}
					</span>
				</div>

				<p class="fp-practice-desc max-w-prose text-sm leading-relaxed">
					{m.practice_lexicon_desc()}
				</p>

				{#if snapshot.learnedCards > 0}
					<div class="space-y-1.5">
						<div class="flex justify-end">
							<span class="fp-figure text-xs font-medium text-saffron-text">
								{snapshot.learnedPct}%
							</span>
						</div>
						<div
							class="h-2 overflow-hidden rounded-full bg-subtle"
							role="progressbar"
							aria-valuenow={snapshot.learnedPct}
							aria-valuemin={0}
							aria-valuemax={100}
							aria-labelledby="practice-lexicon-heading"
						>
							<div
								class="fp-progress-fill h-full rounded-full bg-terracotta"
								style:width="{snapshot.learnedPct}%"
							></div>
						</div>
					</div>
				{/if}

				<form
					class="flex flex-col gap-2.5 pt-1 sm:flex-row sm:items-center"
					onsubmit={(event) => void submitLexiconSearch(event)}
					data-testid="practice-lexicon-search-form"
				>
					<label for="practice-lexicon-search" class="sr-only">{m.lexicon_search_label()}</label>
					<input
						id="practice-lexicon-search"
						type="search"
						class="field-input min-w-0 flex-1"
						placeholder={m.lexicon_search_placeholder()}
						bind:value={searchQuery}
						data-testid="practice-lexicon-search"
					/>
					<div class="flex flex-wrap gap-2">
						<button type="submit" class="btn-secondary text-sm">
							{m.practice_search_cta()}
						</button>
						<a
							href="{resolve('/lexicon')}{snapshot.learnedCards === 0 ? '?scope=all&level=A1' : ''}"
							class="btn-secondary gap-1.5 text-sm"
							data-testid="practice-open-lexicon"
						>
							<span>
								{snapshot.learnedCards === 0
									? m.practice_lexicon_browse_a1()
									: m.practice_lexicon_cta()}
							</span>
							<Icon name="chevron-right" size={16} />
						</a>
					</div>
				</form>
			</section>
		{/if}
	</main>
{/if}

<style>
	.fp-practice-badge {
		display: inline-flex;
		align-items: center;
		min-height: 1.75rem;
		padding: 0.2rem 0.65rem;
		border-radius: var(--fp-r-pill);
		font-size: 0.75rem;
		font-weight: 600;
		background: var(--fp-cream);
		color: var(--fp-ink-soft);
		border: 1px solid var(--fp-border);
	}
	.fp-practice-desc {
		color: var(--fp-ink-soft);
	}
	@media (horizontal-viewport-segments: 2) {
		.fp-practice-bento {
			gap: 2rem;
		}
	}
</style>
