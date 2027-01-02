<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		buildQuickDrillDeck,
		loadPracticeSnapshot,
		type PracticeSnapshot,
		type QuickDrillItem
	} from '$lib/practice/practiceSnapshot';
	import { shellChrome } from '$lib/shell/chrome.svelte';
	import FlipReviewCard from '$lib/srs/FlipReviewCard.svelte';
	import type { ReviewGrade } from '$lib/srs/fsrs';
	import { stopSpeaking, ttsAvailable } from '$lib/audio/tts';
	import { digitKey } from '$lib/utils/digitKey';
	import Icon from '$lib/components/Icon.svelte';
	import InfoBanner from '$lib/components/InfoBanner.svelte';
	import { logDevError } from '$lib/platform/logger';
	import * as m from '$lib/paraglide/messages';

	type DrillPhase = 'idle' | 'starting' | 'active' | 'done';

	let loading = $state(true);
	let loadError = $state(false);
	let snapshot = $state<PracticeSnapshot>({
		learnedCards: 0,
		totalWords: 0,
		learnedPct: 0,
		nativeLanguage: 'hi',
		difficultyTier: 'regular',
		trickyPool: []
	});

	let searchQuery = $state('');

	let drillPhase = $state<DrillPhase>('idle');
	let drillQueue = $state<QuickDrillItem[]>([]);
	let drillIndex = $state(0);
	let drillRevealed = $state(false);
	let drillTotalUnique = $state(0);
	let drillFirstPassRecalled = $state(0);
	const drillRequeued = new SvelteSet<string>();
	let drillCardArea = $state<HTMLElement>();
	let drillGradeGroup = $state<HTMLElement>();

	const canSpeak = ttsAvailable();
	const currentDrillItem = $derived(drillQueue[drillIndex] ?? null);
	const drillProgressPct = $derived(
		drillQueue.length === 0 ? 0 : Math.round((drillIndex / drillQueue.length) * 100)
	);
	const lexiconHref = $derived(
		snapshot.learnedCards === 0 ? `${resolve('/lexicon')}?scope=all&level=A1` : resolve('/lexicon')
	);

	const practiceGrades: readonly { grade: ReviewGrade; label: () => string }[] = [
		{ grade: 'again', label: m.practice_drill_again },
		{ grade: 'good', label: m.practice_drill_got_it }
	];

	// Protect active drills from mid-session chrome distraction and SW reload prompts.
	$effect(() => {
		const active = drillPhase === 'active';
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
		if (drillPhase === 'starting') return;
		drillPhase = 'starting';
		loadError = false;
		try {
			const deck = await buildQuickDrillDeck(snapshot.trickyPool, snapshot.nativeLanguage);
			drillQueue = deck.items;
			drillIndex = 0;
			drillRevealed = false;
			drillTotalUnique = deck.items.length;
			drillFirstPassRecalled = 0;
			drillRequeued.clear();
			drillPhase = deck.items.length > 0 ? 'active' : 'idle';
			await tick();
			drillCardArea?.focus();
		} catch (error) {
			logDevError('practice', 'quick drill load failed', error);
			drillPhase = 'idle';
			loadError = true;
		}
	}

	async function revealDrillCard() {
		if (drillRevealed || drillPhase !== 'active') return;
		drillRevealed = true;
		await tick();
		drillGradeGroup?.focus();
	}

	async function gradeDrillCard(grade: ReviewGrade) {
		const item = currentDrillItem;
		if (!item || !drillRevealed) return;
		stopSpeaking();

		if (grade === 'good') {
			if (!drillRequeued.has(item.key)) {
				drillFirstPassRecalled += 1;
			}
		} else if (!drillRequeued.has(item.key)) {
			drillRequeued.add(item.key);
			drillQueue = [...drillQueue, item];
		}

		if (drillIndex + 1 < drillQueue.length) {
			drillIndex += 1;
			drillRevealed = false;
			await tick();
			drillCardArea?.focus();
		} else {
			drillPhase = 'done';
		}
	}

	function exitDrill() {
		stopSpeaking();
		drillPhase = 'idle';
		drillRevealed = false;
	}

	function onDrillKeydown(event: KeyboardEvent) {
		if (drillPhase !== 'active') return;
		const target = event.target as HTMLElement | null;
		const inInput = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';
		if (inInput) return;

		if (event.key === 'Escape') {
			event.preventDefault();
			exitDrill();
			return;
		}
		if (!drillRevealed && (event.key === ' ' || event.key === 'Enter')) {
			if (target?.tagName === 'BUTTON' || target?.tagName === 'A') return;
			event.preventDefault();
			void revealDrillCard();
			return;
		}
		if (drillRevealed) {
			const digit = digitKey(event);
			if (digit === 1) {
				event.preventDefault();
				void gradeDrillCard('again');
			} else if (digit === 2) {
				event.preventDefault();
				void gradeDrillCard('good');
			}
		}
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

<svelte:window onkeydown={onDrillKeydown} />
<svelte:head><title>{m.practice_title()} · FrenchPath</title></svelte:head>

{#if drillPhase === 'active' && currentDrillItem}
	<main class="page-shell mx-auto max-w-2xl space-y-5" data-testid="practice-drill-stage">
		<div class="flex flex-wrap items-center justify-between gap-2">
			<span class="fp-practice-badge">{m.practice_drill_badge()}</span>
			<div class="flex items-center gap-3">
				<span class="fp-figure text-xs font-medium text-muted" data-testid="practice-drill-counter">
					{drillIndex + 1} / {drillQueue.length}
				</span>
				<button
					type="button"
					class="btn-secondary text-sm"
					onclick={exitDrill}
					data-testid="practice-drill-exit"
				>
					{m.practice_drill_exit()}
				</button>
			</div>
		</div>

		<div class="h-1.5 overflow-hidden rounded-full bg-subtle" aria-hidden="true">
			<div
				class="fp-progress-fill h-full rounded-full bg-terracotta"
				style:width="{drillProgressPct}%"
			></div>
		</div>

		<div bind:this={drillCardArea} tabindex="-1" class="outline-none">
			<FlipReviewCard
				content={currentDrillItem.card}
				lexicon={currentDrillItem.lexicon}
				nativeLanguage={snapshot.nativeLanguage}
				difficultyTier={snapshot.difficultyTier}
				{canSpeak}
				revealed={drillRevealed}
				grading={false}
				grades={practiceGrades}
				flipIntervals={null}
				bind:gradeGroup={drillGradeGroup}
				onReveal={() => void revealDrillCard()}
				onGrade={(grade) => void gradeDrillCard(grade)}
			/>
		</div>
	</main>
{:else if drillPhase === 'done'}
	<main class="page-shell mx-auto max-w-2xl" data-testid="practice-drill-done">
		<section class="surface-card space-y-4 p-6 text-center">
			<div class="fp-medallion mx-auto" aria-hidden="true">
				<Icon name="check" size={30} />
			</div>
			<h1 class="fp-display-md text-balance text-foreground">
				{m.practice_drill_done_title()}
			</h1>
			<p class="mx-auto max-w-md text-sm text-muted">
				{m.practice_drill_done_summary({
					count: String(drillTotalUnique),
					recalled: String(drillFirstPassRecalled)
				})}
			</p>
			<div class="flex flex-wrap justify-center gap-2 pt-2">
				<button
					type="button"
					class="btn-primary text-sm"
					onclick={() => void startQuickDrill()}
					data-testid="practice-drill-again-btn"
				>
					{m.practice_drill_again_cta()}
				</button>
				<button type="button" class="btn-secondary text-sm" onclick={exitDrill}>
					{m.nav_practice()}
				</button>
			</div>
		</section>
	</main>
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
			<section
				class="surface-card space-y-4 p-6"
				aria-labelledby="practice-drill-heading"
				data-testid="practice-quick-drill"
			>
				<div class="flex flex-wrap items-start justify-between gap-3">
					<div class="min-w-0 space-y-1.5">
						<h2 id="practice-drill-heading" class="fp-serif text-xl font-semibold text-foreground">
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
						disabled={drillPhase === 'starting'}
						aria-busy={drillPhase === 'starting'}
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
</style>
