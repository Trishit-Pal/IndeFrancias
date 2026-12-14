<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import { SvelteSet } from 'svelte/reactivity';
	import { parseReviewMode, presentationFor } from '$lib/srs/reviewMode';
	import { createOnceGate } from '$lib/srs/onceGate';
	import { loadCaps } from '$lib/srs/caps';
	import type { Caps } from '$lib/gamification/todayPlan';
	import { resolve } from '$app/paths';
	import ExitGuard from '$lib/components/ExitGuard.svelte';
	import * as m from '$lib/paraglide/messages';
	import { getReviewQueue } from '$lib/srs/queue';
	import { recordReview, parseCardId } from '$lib/srs/review';
	import { isRecalled } from '$lib/srs/contextGrade';
	import { effectiveRetention } from '$lib/assessment/checkpoint';
	import { settingsRepo, srsRepo } from '$lib/db';
	import type { SrsCard } from '$lib/db/schema';
	import { selectTrickyCards } from '$lib/srs/practiceQueue';
	import { loadUnit } from '$lib/content/loader';
	import type { Card } from '$lib/content/schema';
	import { getGloss } from '$lib/content/gloss';
	import { buildLexicon } from '$lib/content/lexicon';
	import GlossText from '$lib/components/GlossText.svelte';
	import CharacterMira from '$lib/components/CharacterMira.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import IconButton from '$lib/components/IconButton.svelte';
	import { isNativePlatform } from '$lib/platform';
	import { tapHaptic } from '$lib/platform/haptics';
	import InfoBanner from '$lib/components/InfoBanner.svelte';
	import type { NativeLanguage } from '$lib/db/schema';
	import { speakFrench, ttsAvailable } from '$lib/audio/tts';
	import { shareProgress } from '$lib/share/shareCard';
	import { previewDue, type ReviewGrade } from '$lib/srs/fsrs';
	import { formatInterval } from '$lib/srs/interval';
	import { digitKey } from '$lib/utils/digitKey';
	import { getLocale } from '$lib/paraglide/runtime';
	import { LANGUAGES, type UiLanguage } from '$lib/i18n/languages';
	import type { ReviewMode } from '$lib/gamification/todayPlan';
	import ContextCard from '$lib/srs/ContextCard.svelte';
	import LeechRescue from '$lib/srs/LeechRescue.svelte';
	import { isLeech } from '$lib/srs/leech';
	import {
		buildContextPrompt,
		glossOnlyPrompt,
		type CandidateCard,
		type ContextPrompt
	} from '$lib/srs/contextCard';
	import { maybeRunFsrsOptimizer } from '$lib/srs/optimizer';

	type ReviewItem = {
		srs: SrsCard;
		content: Card;
		prompt: ContextPrompt | null;
		presentation: ReviewMode | 'flip';
	};
	type Phase = 'loading' | 'reviewing' | 'done' | 'error';

	let phase = $state<Phase>('loading');
	let queue = $state<ReviewItem[]>([]);
	let index = $state(0);
	let revealed = $state(false);
	let reviewedCount = $state(0);
	let goodCount = $state(0);
	let targetRetention = $state(0.9);
	let nativeLanguage = $state<NativeLanguage>('hi');
	let difficultyTier = $state<import('$lib/db/schema').DifficultyTier>('regular');
	let fsrsWeights = $state<number[] | null>(null);
	let sessionStartedAt = Date.now();
	let cardStartedAt = Date.now();
	let sessionDurationMs = $state(0);
	let asrReady = $state(false);
	let ttsReady = $state(false);
	let practiceMode = $state(false);
	let trickyCards = $state<SrsCard[]>([]);
	let loadedCaps = $state<Caps>({ tts: false, asr: false });
	// card ids whose rescue panel was already shown this session (once per card)
	const rescued = new SvelteSet<string>();
	let cardArea = $state<HTMLElement>();
	let gradeGroup = $state<HTMLElement>();

	const mode = $derived(parseReviewMode(page.url.searchParams.get('mode')));
	const currentItem = $derived(queue[index] ?? null);
	const reviewLexicon = $derived(
		currentItem ? buildLexicon([currentItem.content], nativeLanguage) : new Map()
	);
	const canSpeak = ttsAvailable();
	const showRescue = $derived(
		currentItem !== null && isLeech(currentItem.srs) && !rescued.has(currentItem.srs.cardId)
	);
	const accuracyPercent = $derived(
		reviewedCount === 0 ? 0 : Math.round((goodCount / reviewedCount) * 100)
	);

	const grades: { grade: ReviewGrade; label: () => string }[] = [
		{ grade: 'again', label: m.grade_again },
		{ grade: 'hard', label: m.grade_hard },
		{ grade: 'good', label: m.grade_good },
		{ grade: 'easy', label: m.grade_easy }
	];

	const intervalLocale = LANGUAGES[getLocale() as UiLanguage].htmlLang;

	let startingPractice = $state(false);

	/** How long until the card comes back for each grade, e.g. { good: '4 days' }. */
	function intervalsFor(srs: SrsCard): Record<ReviewGrade, string> | undefined {
		try {
			const now = new Date();
			const due = previewDue(srs, { now, targetRetention, weights: fsrsWeights });
			const text = (g: ReviewGrade) =>
				formatInterval(due[g].getTime() - now.getTime(), intervalLocale);
			return { again: text('again'), hard: text('hard'), good: text('good'), easy: text('easy') };
		} catch {
			return undefined;
		}
	}
	const flipIntervals = $derived(
		currentItem && revealed && !practiceMode ? (intervalsFor(currentItem.srs) ?? null) : null
	);
	const contextIntervals = $derived(
		currentItem && !practiceMode ? intervalsFor(currentItem.srs) : undefined
	);

	function formatDuration(ms: number): string {
		const mins = Math.floor(ms / 60_000);
		const secs = Math.floor((ms % 60_000) / 1000);
		return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
	}

	async function loadReviewSession() {
		phase = 'loading';
		practiceMode = false;
		index = 0;
		revealed = false;
		reviewedCount = 0;
		goodCount = 0;
		pendingAnswer = null;
		gradeError = false;
		try {
			const settings = await settingsRepo.getSettings();
			targetRetention = effectiveRetention(settings.targetRetention, settings.difficultyTier);
			nativeLanguage = settings.nativeLanguage;
			difficultyTier = settings.difficultyTier;
			fsrsWeights = settings.fsrsWeights;
			const [due, caps] = await Promise.all([getReviewQueue(), loadCaps()]);
			loadedCaps = caps;
			asrReady = caps.asr;
			ttsReady = caps.tts;
			queue = await resolveContent(due, caps);
			if (queue.length === 0) {
				const allCards = await srsRepo.getAllCards();
				trickyCards = selectTrickyCards(allCards);
			} else {
				trickyCards = [];
			}
			phase = 'reviewing';
			sessionStartedAt = Date.now();
			cardStartedAt = Date.now();
		} catch (error) {
			// A failed IndexedDB read or content load must not leave the page on "Loading…" forever.
			console.error('[review] load failed', error);
			phase = 'error';
		}
	}

	async function startPracticeRound() {
		if (startingPractice || trickyCards.length === 0) return;
		startingPractice = true;
		try {
			const items = await resolveContent(trickyCards, loadedCaps);
			if (items.length === 0) return;
			practiceMode = true;
			queue = items;
			index = 0;
			revealed = false;
			reviewedCount = 0;
			goodCount = 0;
			pendingAnswer = null;
			gradeError = false;
			sessionStartedAt = Date.now();
			cardStartedAt = Date.now();
			phase = 'reviewing';
		} catch {
			phase = 'error';
		} finally {
			startingPractice = false;
		}
	}

	onMount(() => {
		void loadReviewSession();
	});

	async function resolveContent(cards: SrsCard[], caps: Caps): Promise<ReviewItem[]> {
		const unitIds = [...new Set(cards.map((srs) => parseCardId(srs.cardId).unitId))];
		const settled = await Promise.allSettled(unitIds.map((id) => loadUnit(id)));
		const loaded = settled.flatMap((res) => (res.status === 'fulfilled' ? [res.value] : []));
		const byUnitId = new Map(loaded.map((unit) => [unit.id, unit]));

		const candidates: CandidateCard[] = loaded.flatMap((unit) =>
			unit.cards.map((card) => ({ card, unitId: unit.id }))
		);
		const items: ReviewItem[] = [];
		for (const srs of cards) {
			const { unitId, contentId } = parseCardId(srs.cardId);
			try {
				const unit = byUnitId.get(unitId);
				const content = unit?.cards.find((c) => c.id === contentId);
				if (content) {
					const built = buildContextPrompt(content, unitId, candidates, srs.cardId);
					const isSpeaking = srs.skill === 'spokenProduction' || srs.skill === 'spokenInteraction';
					const presentation = presentationFor(srs, mode, built !== null, caps, isSpeaking);
					// mature card without a sentence: typed recall against the gloss
					const prompt = built ?? (presentation === 'flip' ? null : glossOnlyPrompt(content));
					items.push({ srs, content, prompt, presentation });
				}
			} catch {
				// Skip cards whose unit can't be resolved (e.g. removed content).
			}
		}
		return items;
	}

	async function dismissRescue() {
		if (!currentItem) return;
		rescued.add(currentItem.srs.cardId);
		cardStartedAt = Date.now(); // reading the panel is not answer time
		await tick();
		const first = cardArea?.querySelector<HTMLElement>('input, button');
		first?.focus();
	}

	// Grading awaits an IndexedDB write; a second tap in that window must not
	// record the same card twice (it would corrupt the FSRS state).
	const gradeGate = createOnceGate();
	let grading = $state(false); // mirrors the gate for the disabled attribute
	let gradeError = $state(false);

	/**
	 * Saves a grade, then moves to the next card (or straight to the summary with `endAfter`).
	 * Resolves `false` when the save failed: nothing was saved and the card stays on screen.
	 */
	async function grade(
		grade: ReviewGrade,
		measuredMs?: number,
		endAfter = false
	): Promise<boolean> {
		const item = currentItem;
		if (!item) return false;
		try {
			await gradeGate.run(async () => {
				gradeError = false;
				grading = true;
				try {
					await gradeItem(item, grade, measuredMs, endAfter);
				} finally {
					grading = false;
				}
			});
			return true;
		} catch {
			// recordReview is one transaction: nothing was saved and the card stays for another tap.
			gradeError = true;
			return false;
		}
	}

	// A context card that is answered but still waiting on Continue. It has already told the
	// learner when it comes back, so ending the session must save it, not drop it.
	let pendingAnswer: { grade: ReviewGrade; durationMs: number } | null = null;

	async function endSession(): Promise<boolean> {
		const pending = pendingAnswer;
		// A pending answer is saved first and the session ends from inside that save, so the
		// next card is never shown. If the save fails the session stays open with the answer kept.
		if (pending) return grade(pending.grade, pending.durationMs, true);
		// Nothing waiting to be saved: end now, even if an earlier grade failed to save.
		if (phase === 'reviewing') finishSession();
		return true;
	}

	async function gradeItem(
		item: ReviewItem,
		grade: ReviewGrade,
		measuredMs?: number,
		endAfter = false
	) {
		if (isNativePlatform()) void tapHaptic();
		else if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(10);
		if (!practiceMode) {
			await recordReview(item.srs, grade, {
				targetRetention,
				durationMs: measuredMs ?? Date.now() - cardStartedAt,
				weights: fsrsWeights
			});
		}
		// Cleared only once the review is saved: a failed save keeps the answer for a retry.
		pendingAnswer = null;
		reviewedCount += 1;
		if (isRecalled(grade)) goodCount += 1;
		if (!endAfter && index + 1 < queue.length) {
			index += 1;
			revealed = false;
			cardStartedAt = Date.now();
			// a flip card has no component to claim focus; context cards focus themselves on mount
			await tick();
			cardArea?.querySelector<HTMLElement>('[data-testid="reveal"]')?.focus();
		} else {
			finishSession();
		}
	}

	function finishSession() {
		sessionDurationMs = Date.now() - sessionStartedAt;
		phase = 'done';
		if (!practiceMode) void maybeRunFsrsOptimizer();
	}

	async function reveal() {
		revealed = true;
		// Focus the group, not a grade: a held Enter must not grade the card by accident.
		await tick();
		gradeGroup?.focus();
	}

	// 1–4 grade a revealed flip card (context cards handle their own number keys).
	function onKeydown(event: KeyboardEvent) {
		if (phase !== 'reviewing' || showRescue || !revealed) return;
		if (currentItem?.presentation !== 'flip') return;
		const picked = grades[(digitKey(event) ?? 0) - 1];
		if (picked) void grade(picked.grade);
	}
</script>

<svelte:head><title>{m.nav_review()} · FrenchPath</title></svelte:head>
<svelte:window onkeydown={onKeydown} />

<main class="page-shell">
	<div class="flex items-center justify-between gap-3">
		<a
			class="inline-flex min-h-11 items-center text-sm text-muted hover:underline"
			href={resolve('/')}
		>
			{m.common_home()}
		</a>
		{#if phase === 'reviewing' && reviewedCount > 0}
			<button
				type="button"
				class="inline-flex min-h-11 items-center text-sm text-muted hover:underline"
				data-testid="review-end"
				disabled={grading}
				onclick={endSession}
			>
				{m.review_end_session()}
			</button>
		{/if}
	</div>

	{#if phase === 'loading'}
		<h1 class="sr-only">{m.nav_review()}</h1>
		<p class="mt-6 text-muted" role="status">{m.review_loading()}</p>
	{:else if phase === 'error'}
		<h1 class="fp-display-md mt-4 text-foreground">{m.nav_review()}</h1>
		<InfoBanner variant="error" role="alert" class="mt-4">
			<p>{m.review_load_error()}</p>
			<button
				type="button"
				class="btn-secondary mt-3 min-h-11 text-sm"
				data-testid="review-load-retry"
				onclick={() => void loadReviewSession()}
			>
				{m.common_retry()}
			</button>
		</InfoBanner>
	{:else if phase === 'reviewing' && currentItem}
		{#if !showRescue}
			<h1 class="sr-only">{m.nav_review()}</h1>
		{/if}
		<p class="mt-2 text-sm text-muted">
			{m.review_queue_progress({ current: index + 1, total: queue.length })}
		</p>

		{#if practiceMode}
			<InfoBanner variant="note" class="mt-3 text-xs" data-testid="review-practice-banner">
				{m.review_practice_banner()}
			</InfoBanner>
		{/if}

		{#if gradeError}
			<InfoBanner variant="error" role="alert" class="mt-4">
				<p data-testid="review-grade-error">{m.review_grade_error()}</p>
			</InfoBanner>
		{/if}

		<div bind:this={cardArea}>
			{#if showRescue}
				{#key currentItem.srs.cardId}
					<div class="mt-4">
						<LeechRescue
							content={currentItem.content}
							exampleGloss={currentItem.content.example
								? getGloss(currentItem.content.example, nativeLanguage).primary
								: ''}
							canSpeak={ttsReady}
							onDone={dismissRescue}
						/>
					</div>
				{/key}
			{:else if currentItem.prompt && currentItem.presentation !== 'flip'}
				{#key currentItem.srs.cardId}
					<div class="mt-4">
						<ContextCard
							prompt={currentItem.prompt}
							mode={currentItem.presentation as ReviewMode}
							gloss={getGloss(currentItem.content, nativeLanguage).primary}
							asr={asrReady}
							intervals={contextIntervals}
							onPending={(grade, durationMs) => (pendingAnswer = { grade, durationMs })}
							onAnswered={grade}
						/>
					</div>
				{/key}
			{:else}
				<div class="fp-flip-card mt-4 lg:mx-auto lg:max-w-2xl">
					<div class="fp-flip-inner" class:fp-flipped={revealed}>
						<!-- inert: the face that isn't showing is out of the tab order and the a11y tree. -->
						<section class="fp-flip-front surface-card p-6 text-center shadow-sm" inert={revealed}>
							{#if difficultyTier === 'hard' && !revealed}
								<p class="text-3xl font-bold text-muted" data-testid="hard-prompt">
									{m.review_hard_prompt()}
								</p>
							{:else}
								<div class="flex items-center justify-center gap-2">
									<h2 class="fp-display-lg text-balance text-foreground">
										<GlossText text={currentItem.content.french} lexicon={reviewLexicon} />
									</h2>
									{#if canSpeak}
										<IconButton
											icon="speaker"
											label={m.audio_play()}
											onclick={() => speakFrench(currentItem.content.french)}
										/>
									{/if}
								</div>
								{#if currentItem.content.gender !== 'none'}
									<p class="mt-1 text-xs text-muted">
										{currentItem.content.gender === 'masculine'
											? m.review_gender_masculine()
											: m.review_gender_feminine()}
									</p>
								{/if}
							{/if}

							{#if difficultyTier === 'easy' && !revealed}
								{@const gloss = getGloss(currentItem.content, nativeLanguage)}
								<p class="mt-3 text-sm text-muted" data-testid="easy-gloss-hint">{gloss.primary}</p>
							{/if}
						</section>

						<section
							class="fp-flip-back surface-card p-6 text-center shadow-sm"
							data-testid="card-back"
							inert={!revealed}
						>
							{#if currentItem}
								{@const gloss = getGloss(currentItem.content, nativeLanguage)}
								<div class="flex items-center justify-center gap-2">
									<p class="fp-display-lg text-balance text-foreground">
										<GlossText text={currentItem.content.french} lexicon={reviewLexicon} />
									</p>
									{#if canSpeak}
										<IconButton
											icon="speaker"
											label={m.audio_play()}
											onclick={() => speakFrench(currentItem.content.french)}
										/>
									{/if}
								</div>
								{#if currentItem.content.gender !== 'none'}
									<p class="mt-1 text-xs text-muted">
										{currentItem.content.gender === 'masculine'
											? m.review_gender_masculine()
											: m.review_gender_feminine()}
									</p>
								{/if}
								<div class="mt-4 border-t border-border pt-4 text-left">
									<p
										class="text-foreground"
										style="font-family: var(--fp-font-hindi); color: var(--fp-saffron-text)"
									>
										{gloss.primary}
									</p>
									{#if gloss.secondary}
										<p class="text-muted">{gloss.secondary}</p>
									{/if}
									{#if currentItem.content.example}
										<p class="mt-3 text-sm text-muted italic">
											"{currentItem.content.example.french}"
										</p>
									{/if}
								</div>
							{/if}
						</section>
					</div>
				</div>

				{#if revealed}
					<div
						bind:this={gradeGroup}
						class="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:mx-auto lg:max-w-2xl"
						role="group"
						aria-label={m.review_grade_prompt()}
						tabindex="-1"
						data-testid="grade-buttons"
					>
						{#each grades as g, i (g.grade)}
							<button
								type="button"
								class="fp-grade-btn fp-grade-btn--{g.grade}"
								data-grade={g.grade}
								aria-keyshortcuts={String(i + 1)}
								disabled={grading}
								onclick={() => grade(g.grade)}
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
				{:else}
					<button
						type="button"
						class="btn-primary mt-5 w-full lg:mx-auto lg:block lg:max-w-2xl"
						data-testid="reveal"
						onclick={reveal}
					>
						{m.review_show_answer()}
					</button>
				{/if}
			{/if}
		</div>

		{#if index === 0 && !practiceMode}
			<div class="mt-5 flex items-center gap-2 lg:mx-auto lg:max-w-2xl">
				<CharacterMira size="xs" animate={false} />
				<p class="text-xs text-muted">{m.review_fsrs_tip()}</p>
			</div>
		{/if}
	{:else if phase === 'reviewing'}
		<div class="mt-10 text-center" data-testid="no-reviews">
			<span class="fp-medallion" aria-hidden="true"><Icon name="check" size={34} /></span>
			<h1 class="fp-display-md mt-3 text-balance text-foreground">
				{m.review_nothing_title()}
			</h1>
			<p class="mt-1 text-muted">{m.review_nothing_desc()}</p>
			<div class="mt-6 flex flex-wrap justify-center gap-3">
				{#if trickyCards.length > 0}
					<button
						type="button"
						class="btn-secondary min-h-11"
						data-testid="review-practice-tricky"
						disabled={startingPractice}
						onclick={() => void startPracticeRound()}
					>
						{m.review_practice_cta({ count: String(trickyCards.length) })}
					</button>
				{/if}
				<a class="btn-primary inline-flex min-h-11 items-center" href={resolve('/')}>
					{m.common_back_to_path()}
				</a>
			</div>
		</div>
	{:else if phase === 'done'}
		<div class="mt-10 text-center" data-testid="review-done">
			<span class="fp-medallion" aria-hidden="true"><Icon name="spark" size={34} /></span>
			<h1 class="fp-display-md mt-3 text-balance text-foreground">
				{practiceMode ? m.review_practice_complete() : m.review_complete()}
			</h1>
			{#if practiceMode}
				<p class="mt-2 text-xs text-muted">{m.review_practice_banner()}</p>
			{/if}
			<ul class="mt-3 space-y-1 text-sm text-muted">
				<li data-testid="review-summary-accuracy">
					{m.review_session_accuracy({ percent: accuracyPercent })}
				</li>
				<li data-testid="review-summary-time">
					{m.review_session_time({ time: formatDuration(sessionDurationMs) })}
				</li>
				<li data-testid="review-summary-cards">
					{m.review_session_cards({ count: reviewedCount })}
				</li>
			</ul>
			<button
				type="button"
				class="btn-secondary mt-4"
				data-testid="share-review"
				onclick={() =>
					void shareProgress({
						title: m.share_review_done(),
						subtitle: `${m.review_session_cards({ count: reviewedCount })} · ${m.review_session_accuracy({ percent: accuracyPercent })}`
					})}
			>
				{m.share_progress()}
			</button>
			<a class="btn-primary mt-4 inline-block" href={resolve('/')}>{m.common_back_to_path()}</a>
		</div>
	{/if}
	<ExitGuard
		active={() =>
			!practiceMode && phase === 'reviewing' && (reviewedCount > 0 || pendingAnswer !== null)}
		beforeLeave={endSession}
		title={m.review_exit_title()}
		body={m.review_exit_body()}
		confirmLabel={m.review_exit_confirm()}
	/>
</main>
