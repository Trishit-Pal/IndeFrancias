<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import ExitGuard from '$lib/components/ExitGuard.svelte';
	import { tick } from 'svelte';
	import { tapHaptic } from '$lib/platform/haptics';
	import { loadUnit, listUnitSummaries, buildLessonLexicon } from '$lib/content/loader';
	import GlossMarkdown from '$lib/components/GlossMarkdown.svelte';
	import type { Unit } from '$lib/content/schema';
	import type { Lexicon } from '$lib/content/lexicon';
	import { gradeExercise, scorePercent, type ExerciseResponse } from '$lib/lesson/engine';
	import { evaluateRubric, type RubricHint } from '$lib/lesson/rubric';
	import { completeLesson, type CompleteOutcome } from '$lib/lesson/complete';
	import { computeUnitStates, isUnitLocked, pickCurrentUnitId } from '$lib/lesson/progression';
	import {
		availableGates,
		lockReasonDescriptorForUnit,
		type GateDefinition
	} from '$lib/lesson/gates';
	import { formatLockReason } from '$lib/i18n/formatters';
	import { passedAssessmentIds } from '$lib/assessment/checkpoint';
	import CoachTip from '$lib/components/CoachTip.svelte';
	import XpFloat from '$lib/components/XpFloat.svelte';
	import { tipForUnit } from '$lib/profile/frenchTips';
	import { progressRepo, settingsRepo } from '$lib/db';
	import { getGloss, getBridgeCopy } from '$lib/content/gloss';
	import type { ConfidenceSnapshot, NativeLanguage } from '$lib/db/schema';
	import { ensurePersistence } from '$lib/pwa/persist';
	import { shareProgress } from '$lib/share/shareCard';
	import RecordCompare from '$lib/audio/RecordCompare.svelte';
	import Exercise from '$lib/lesson/exercises/Exercise.svelte';
	import GlossText from '$lib/components/GlossText.svelte';
	import LessonShell from '$lib/components/LessonShell.svelte';
	import ExerciseChrome from '$lib/components/ExerciseChrome.svelte';
	import LessonComplete from '$lib/components/LessonComplete.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import InfoBanner from '$lib/components/InfoBanner.svelte';
	import CharacterLeo from '$lib/components/CharacterLeo.svelte';
	import CharacterMira from '$lib/components/CharacterMira.svelte';
	import { fly, fade } from 'svelte/transition';
	import * as m from '$lib/paraglide/messages';
	import { createOnceGate } from '$lib/srs/onceGate';
	import { refreshDueCount } from '$lib/shell/chrome.svelte';
	import { shuffledIndices } from '$lib/utils/seededShuffle';
	import { digitKey } from '$lib/utils/digitKey';

	type Phase = 'loading' | 'intro' | 'bridge-quiz' | 'exercise' | 'finished' | 'error' | 'locked';

	let unit = $state<Unit | null>(null);
	let phase = $state<Phase>('loading');
	let saveError = $state(false);

	let reducedMotion = $state(false);
	let nativeLanguage = $state<NativeLanguage>('hi');
	let index = $state(0);
	let response = $state<ExerciseResponse | null>(null);
	let submitted = $state(false);
	let correct = $state(false);
	let correctCount = $state(0);
	let outcome = $state<CompleteOutcome | null>(null);
	let showFrenchTips = $state(true);
	let nextUnitId = $state<string | null>(null);
	let nextGate = $state<GateDefinition | null>(null);
	let xpFloat = $state(0);
	let bridgeQuizIndex = $state<number | null>(null);
	let bridgeQuizSubmitted = $state(false);
	// Shuffled display order for the bridge-quiz options (see McqExercise). Fixed
	// for this visit, so a retry after a wrong pick keeps the same layout.
	const bridgeOrderNonce = Math.random().toString(36).slice(2);
	const bridgeQuizOrder = $derived(
		shuffledIndices(
			unit?.bridge?.quiz?.options.length ?? 0,
			`${bridgeOrderNonce}:${unit?.id ?? ''}`
		)
	);
	let showConfidencePulse = $state(false);
	let confidenceAnswered = $state(false);
	let pendingAdvance = $state(false);
	let lockReason = $state<string | null>(null);
	let lexicon = $state<Lexicon>(new Map());
	let hintsUsed = $state(0);
	let hintText = $state<string | null>(null);
	let rubricHints = $state<RubricHint[]>([]);
	const MAX_LESSON_HINTS = 2;
	const COMPACT_VOCAB_LIMIT = 8;
	let vocabExpanded = $state(false);
	let loadSeq = 0;
	let lessonStartedAt = 0;

	const visibleCards = $derived(
		unit
			? vocabExpanded || unit.cards.length <= COMPACT_VOCAB_LIMIT
				? unit.cards
				: unit.cards.slice(0, COMPACT_VOCAB_LIMIT)
			: []
	);

	const bridgeCopy = $derived(unit?.bridge ? getBridgeCopy(unit.bridge, nativeLanguage) : null);

	const current = $derived(unit?.exercises[index] ?? null);
	const total = $derived(unit?.exercises.length ?? 0);
	const score = $derived(scorePercent(correctCount, total));
	const progress = $derived(total === 0 ? 0 : Math.round((index / total) * 100));

	async function loadLesson(unitId: string) {
		const seq = ++loadSeq;
		phase = 'loading';
		saveError = false;
		unit = null;
		nextUnitId = null;
		nextGate = null;
		xpFloat = 0;
		vocabExpanded = false;
		advancing = false;
		try {
			const settings = await settingsRepo.getSettings();
			if (seq !== loadSeq) return;
			reducedMotion =
				settings.reduceMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
			nativeLanguage = settings.nativeLanguage;
			showFrenchTips = settings.showFrenchTips;
			const passed = await passedAssessmentIds();
			const all = await progressRepo.getAllProgress();
			if (seq !== loadSeq) return;
			const progressById = Object.fromEntries(all.map((p) => [p.lessonId, p]));
			if (isUnitLocked(unitId, listUnitSummaries(), progressById, passed, settings.placedLevel)) {
				lockReason = formatLockReason(
					lockReasonDescriptorForUnit(
						unitId,
						listUnitSummaries(),
						progressById,
						passed,
						settings.placedLevel
					)
				);
				phase = 'locked';
				return;
			}
			lockReason = null;
			const loadedUnit = await loadUnit(unitId);
			const loadedLexicon = await buildLessonLexicon(unitId, nativeLanguage);
			if (seq !== loadSeq) return;
			unit = loadedUnit;
			lexicon = loadedLexicon;
			index = 0;
			hintsUsed = 0;
			hintText = null;
			rubricHints = [];
			response = null;
			submitted = false;
			correct = false;
			correctCount = 0;
			outcome = null;
			bridgeQuizIndex = null;
			bridgeQuizSubmitted = false;
			confidenceAnswered = false;
			showConfidencePulse = false;
			pendingAdvance = false;
			lessonStartedAt = Date.now();
			phase = 'intro';
		} catch {
			if (seq !== loadSeq) return;
			phase = 'error';
		}
	}

	$effect(() => {
		const unitId = page.params.unitId;
		if (!unitId) return;
		void loadLesson(unitId);
		return () => {
			loadSeq++;
		};
	});

	const hasProgress = () => index > 0 || response !== null || submitted;
	/** Confirms before a mid-lesson departure (close glyph, tab bar, browser back). */
	let exitGuard = $state<ExitGuard | null>(null);

	/** After grading, focus the feedback so a reflex second Enter can't skip past it. */
	let feedbackEl = $state<HTMLElement | null>(null);
	let exerciseHostEl = $state<HTMLElement | null>(null);
	let confidenceEl = $state<HTMLElement | null>(null);

	function focusCurrentExercise() {
		void tick().then(() => {
			const input = exerciseHostEl?.querySelector<HTMLInputElement | HTMLTextAreaElement>(
				'input:not([disabled]), textarea:not([disabled])'
			);
			if (input) input.focus({ preventScroll: true });
			else exerciseHostEl?.focus({ preventScroll: true });
		});
	}

	function onWindowKeydown(event: KeyboardEvent) {
		if (phase === 'exercise' && showConfidencePulse && event.key === 'Escape') {
			event.preventDefault();
			void dismissConfidence();
			return;
		}
		if (phase !== 'bridge-quiz' || !unit?.bridge?.quiz) return;
		const key = digitKey(event);
		if (key === null) return;
		const target = bridgeQuizOrder[key - 1];
		if (target === undefined) return;
		event.preventDefault();
		bridgeQuizIndex = target;
		bridgeQuizSubmitted = true;
	}

	/** Enter inside the exercise form submits the answer, or continues once graded. */
	function onAnswerSubmit(event: SubmitEvent) {
		event.preventDefault();
		if (submitted) void advance();
		else if (response !== null) check();
	}

	function check() {
		if (!current || !response) return;
		correct = gradeExercise(current, response);
		if (correct) correctCount += 1;
		submitted = true;
		void tapHaptic();
		void tick().then(() => feedbackEl?.focus({ preventScroll: true }));
		rubricHints =
			(response.type === 'cloze' || response.type === 'translation') && !correct
				? evaluateRubric(response.text, current, nativeLanguage)
				: [];
		if (!correct && 'coachNote' in current && current.coachNote) {
			hintText = current.coachNote;
		} else if (!correct && current.type === 'mcq' && current.explanation) {
			hintText = current.explanation;
		}
	}

	function hintForExercise(ex: typeof current): string | null {
		if (!ex) return null;
		if ('hint' in ex && ex.hint) return ex.hint;
		if (ex.type === 'mcq') return ex.explanation ?? m.hint_fallback_mcq();
		if (ex.type === 'cloze' || ex.type === 'dictation') return m.hint_fallback_vocab();
		if (ex.type === 'translation') return m.hint_fallback_translation();
		if (ex.type === 'conjugation') return m.hint_fallback_conjugation({ verb: ex.verb });
		if (ex.type === 'gender') return m.hint_fallback_gender();
		return m.hint_fallback_default();
	}

	function applyHint() {
		if (!current || hintsUsed >= MAX_LESSON_HINTS || submitted) return;
		hintsUsed += 1;
		hintText = hintForExercise(current);
	}

	async function advance() {
		if (!unit) return;
		const midpoint = Math.ceil(total / 2);
		if (!confidenceAnswered && index + 1 >= midpoint && total > 1) {
			showConfidencePulse = true;
			pendingAdvance = true;
			void tick().then(() => confidenceEl?.focus({ preventScroll: true }));
			return;
		}
		await continueAdvance();
	}

	// Finishing awaits the lesson write; the Finish button and a reflex Enter must
	// not both record the lesson (that doubled XP, lessons and attempts).
	const advanceGate = createOnceGate();
	let advancing = $state(false); // mirrors the gate for the disabled attribute

	// A failed save keeps the learner on the last exercise with every answer intact and offers
	// a retry through this same gate. completeLesson is one transaction, so a failure wrote nothing.
	async function continueAdvance() {
		try {
			await advanceGate.run(async () => {
				saveError = false;
				advancing = true;
				try {
					await advanceOrFinish();
				} finally {
					advancing = false;
				}
			});
		} catch {
			saveError = true;
		}
	}

	/** Next unlocked lesson or newly unlocked checkpoint gate after finishing `finishedId`. */
	async function findNextStep(
		finishedId: string
	): Promise<{ nextUnitId: string | null; nextGate: GateDefinition | null }> {
		const [all, passed, settings] = await Promise.all([
			progressRepo.getAllProgress(),
			passedAssessmentIds(),
			settingsRepo.getSettings()
		]);
		const summaries = listUnitSummaries();
		const progressById = Object.fromEntries(all.map((p) => [p.lessonId, p]));
		const states = computeUnitStates(summaries, progressById, passed, settings.placedLevel);
		const unitId = pickCurrentUnitId(summaries, states, settings.placedLevel, finishedId);
		const gate = unitId
			? null
			: (availableGates(progressById, passed, settings.placedLevel)[0] ?? null);
		return { nextUnitId: unitId, nextGate: gate };
	}

	async function advanceOrFinish() {
		if (!unit) return;
		if (index + 1 < unit.exercises.length) {
			index += 1;
			response = null;
			submitted = false;
			correct = false;
			hintText = null;
			rubricHints = [];
			focusCurrentExercise();
		} else {
			const durationMs = lessonStartedAt > 0 ? Date.now() - lessonStartedAt : 0;
			outcome = await completeLesson(unit, { correct: correctCount, total, score }, { durationMs });
			// Best-effort: the lesson is already saved, so this must not fail the finish (or a retry re-awards).
			await ensurePersistence().catch(() => false);
			void refreshDueCount();
			phase = 'finished';
			xpFloat = outcome.goalXp;
			// The summary card is the celebration for an ordinary lesson (no second
			// "Lesson complete" overlay to tap through); milestones keep theirs elsewhere.
			const step = await findNextStep(unit.id).catch(() => ({
				nextUnitId: null,
				nextGate: null
			}));
			nextUnitId = step.nextUnitId;
			nextGate = step.nextGate;
		}
	}

	async function answerConfidence(choice: ConfidenceSnapshot['choice']) {
		const unitId = unit?.id;
		showConfidencePulse = false;
		confidenceAnswered = true;
		try {
			if (unitId) {
				const snapshots = [
					...((await settingsRepo.getSettings()).confidenceSnapshots ?? []),
					{ unitId, index, choice }
				].slice(-20);
				await settingsRepo.saveSettings({ confidenceSnapshots: snapshots });
			}
		} catch {
			// Best-effort reflection pulse: never trap the learner mid-lesson if storage rejects.
		} finally {
			await dismissConfidence();
		}
	}

	/** Escape: skip the midpoint reflection without recording a snapshot. */
	async function dismissConfidence() {
		showConfidencePulse = false;
		confidenceAnswered = true;
		if (pendingAdvance) {
			pendingAdvance = false;
			await continueAdvance();
		}
	}
</script>

<svelte:head><title>{unit ? unit.title : m.nav_learn()} · FrenchPath</title></svelte:head>
<svelte:window onkeydown={onWindowKeydown} />

<main class="page-shell">
	<div
		class="mx-auto w-full {phase === 'exercise' && current?.type === 'reading'
			? 'max-w-4xl'
			: 'max-w-2xl'}"
	>
		{#if phase === 'loading'}
			<div class="mt-5 space-y-6" aria-busy="true">
				<h1 class="sr-only">{m.lesson_loading()}</h1>
				<p class="sr-only" role="status">{m.lesson_loading()}</p>
				<div class="fp-skeleton h-8 w-44"></div>
				<div class="fp-skeleton mt-6 h-40 w-full"></div>
				<div class="fp-skeleton mt-4 h-24 w-full"></div>
			</div>
		{:else if phase === 'error'}
			<h1 class="fp-display-md text-foreground">{m.lesson_load_error_title()}</h1>
			<InfoBanner variant="error" role="alert" class="mt-3">
				<p class="text-sm">{m.lesson_load_error_body()}</p>
				<div class="mt-3 flex flex-wrap gap-2">
					<button
						type="button"
						class="btn-primary min-h-11 text-sm"
						data-testid="lesson-load-retry"
						onclick={() => {
							const unitId = page.params.unitId;
							if (unitId) void loadLesson(unitId);
						}}
					>
						{m.common_retry()}
					</button>
					<a class="btn-secondary inline-flex min-h-11 items-center text-sm" href={resolve('/')}>
						{m.error_home()}
					</a>
				</div>
			</InfoBanner>
		{:else if phase === 'locked'}
			<div class="surface-card p-6 text-center" data-testid="locked">
				<span class="fp-medallion fp-medallion--quiet" aria-hidden="true">
					<Icon name="lock" size={30} />
				</span>
				<h1 class="mt-2 text-lg font-semibold text-foreground">{m.lesson_locked_title()}</h1>
				{#if lockReason}
					<p class="text-sm text-muted">{lockReason}</p>
				{:else}
					<p class="text-sm text-muted">{m.lesson_locked_desc()}</p>
				{/if}
				<a class="btn-primary mt-4 inline-block" href={resolve('/')}>{m.common_back_to_path()}</a>
			</div>
		{:else if phase === 'intro' && unit}
			<a
				class="inline-flex min-h-11 items-center text-sm text-muted hover:underline"
				href={resolve('/')}
			>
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
						<h2 class="fp-eyebrow text-muted">
							{m.lesson_new_words()}
						</h2>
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
					onclick={() => {
						if (unit?.bridge?.quiz) {
							bridgeQuizIndex = null;
							bridgeQuizSubmitted = false;
							phase = 'bridge-quiz';
						} else {
							phase = 'exercise';
							focusCurrentExercise();
						}
					}}
				>
					{m.lesson_start({ count: total })}
				</button>
			</div>
		{:else if phase === 'bridge-quiz' && unit?.bridge?.quiz}
			{@const quiz = unit.bridge.quiz}
			{@const bridgeCorrect = bridgeQuizIndex === quiz.answerIndex}
			<h1 class="fp-display-md mt-4 text-foreground">{m.lesson_quick_check()}</h1>
			<p class="mt-2 text-muted">{quiz.prompt}</p>
			<ul class="mt-4 space-y-2">
				{#each bridgeQuizOrder as i, pos (i)}
					<li>
						<button
							type="button"
							class="surface-card fp-pressable min-h-11 w-full p-3 text-left {bridgeQuizSubmitted &&
							bridgeQuizIndex === i
								? i === quiz.answerIndex
									? 'option-correct'
									: 'option-incorrect'
								: bridgeQuizIndex === i
									? 'ring-2 ring-primary'
									: ''}"
							aria-keyshortcuts={String(pos + 1)}
							data-testid="bridge-quiz-option"
							data-option-index={i}
							onclick={() => {
								bridgeQuizIndex = i;
								bridgeQuizSubmitted = true;
							}}
						>
							<kbd class="fp-key-hint" aria-hidden="true">{pos + 1}</kbd>{quiz.options[i]}
						</button>
					</li>
				{/each}
			</ul>
			{#if bridgeQuizSubmitted && !bridgeCorrect}
				<p class="mt-3 text-sm text-error" role="alert">{m.lesson_try_again()}</p>
			{/if}
			<button
				type="button"
				class="btn-primary mt-4 w-full"
				disabled={!bridgeCorrect}
				data-testid="bridge-quiz-continue"
				onclick={() => {
					phase = 'exercise';
					focusCurrentExercise();
				}}
			>
				{m.lesson_continue_exercises()}
			</button>
		{:else if phase === 'exercise' && current && unit}
			<h1 class="sr-only">{unit.title}</h1>
			<LessonShell {progress} current={index + 1} {total} onExit={() => exitGuard?.requestExit()}>
				{#if showConfidencePulse}
					<section
						class="surface-card space-y-4 p-5 text-center outline-none"
						data-testid="confidence-pulse"
						aria-labelledby="confidence-title"
						tabindex="-1"
						bind:this={confidenceEl}
					>
						<h2 id="confidence-title" class="text-lg font-semibold text-foreground">
							{m.confidence_pulse_title()}
						</h2>
						<p class="text-sm text-muted">{m.confidence_pulse_desc()}</p>
						<!-- Wraps to a second row when a one-word label (ml, kn, ta) outgrows a third of the card. -->
						<div class="flex flex-wrap gap-2">
							<button
								type="button"
								class="btn-secondary min-h-11 flex-1 text-sm"
								data-testid="confidence-low"
								onclick={() => answerConfidence('low')}
							>
								{m.confidence_low()}
							</button>
							<button
								type="button"
								class="btn-primary min-h-11 flex-1 text-sm"
								data-testid="confidence-ok"
								onclick={() => answerConfidence('ok')}
							>
								{m.confidence_ok()}
							</button>
							<button
								type="button"
								class="btn-secondary min-h-11 flex-1 text-sm"
								data-testid="confidence-high"
								onclick={() => answerConfidence('high')}
							>
								{m.confidence_high()}
							</button>
						</div>
						<div>
							<button
								type="button"
								class="btn-secondary min-h-11 px-4 text-sm"
								data-testid="confidence-skip"
								onclick={() => void dismissConfidence()}
							>
								{m.confidence_skip()}
							</button>
						</div>
					</section>
				{:else}
					<ExerciseChrome
						{unit}
						exercise={current}
						hintsRemaining={MAX_LESSON_HINTS - hintsUsed}
						onHint={applyHint}
						hintDisabled={submitted || hintsUsed >= MAX_LESSON_HINTS}
					/>

					<!-- One form so Enter in any input submits (check) or continues once graded. -->
					<form onsubmit={onAnswerSubmit}>
						<div class="grid grid-cols-1 grid-rows-1 overflow-x-clip">
							{#key current.id}
								<div
									bind:this={exerciseHostEl}
									tabindex="-1"
									class="surface-card col-start-1 row-start-1 p-4 outline-none"
									in:fly={{ x: 20, duration: reducedMotion ? 0 : 300 }}
								>
									<Exercise
										exercise={current}
										bind:response
										{submitted}
										{hintText}
										{lexicon}
										coachNote={current.coachNote ?? null}
									/>
								</div>
							{/key}
						</div>

						{#if submitted}
							<div
								transition:fade={{ duration: reducedMotion ? 0 : 200 }}
								class="mt-5 flex items-start gap-3 rounded-2xl p-3 text-sm font-medium outline-none {correct
									? 'feedback-correct animate-scale-in fp-feedback-pulse'
									: 'feedback-incorrect animate-shake'}"
								data-testid="feedback"
								role="status"
								aria-live="polite"
								tabindex="-1"
								bind:this={feedbackEl}
							>
								{#if correct}
									<CharacterLeo size="sm" animate={!reducedMotion} />
								{:else}
									<CharacterMira size="sm" animate={!reducedMotion} />
								{/if}
								<div class="flex flex-col gap-2">
									<span>{correct ? m.lesson_correct() : m.lesson_incorrect()}</span>
									{#each rubricHints as h (h.ruleId)}
										<p class="fp-rubric-hint" data-testid="rubric-hint" aria-live="polite">
											<span class="fp-rubric-hint__label">{m.rubric_hint_label()}</span>
											{h.hint}
										</p>
									{/each}
								</div>
							</div>
							<button
								type="submit"
								class="btn-primary mt-4 w-full"
								data-testid="continue"
								disabled={advancing}
							>
								{index + 1 < total ? m.lesson_continue() : m.lesson_finish()}
							</button>
							{#if saveError}
								<InfoBanner variant="error" role="alert" class="mt-4">
									<p>{m.lesson_save_error()}</p>
									<button
										type="button"
										class="btn-secondary mt-3 text-sm"
										disabled={advancing}
										onclick={() => void continueAdvance()}
									>
										{m.common_retry()}
									</button>
								</InfoBanner>
							{/if}
						{:else}
							<button
								type="submit"
								class="btn-primary mt-6 w-full"
								data-testid="check"
								disabled={response === null}
							>
								{m.lesson_check()}
							</button>
						{/if}
					</form>
				{/if}
			</LessonShell>

			<ExitGuard bind:this={exitGuard} active={() => phase === 'exercise' && hasProgress()} />
		{:else if phase === 'finished'}
			<LessonComplete
				{score}
				{correctCount}
				{total}
				{outcome}
				{nextUnitId}
				{nextGate}
				{reducedMotion}
				onShare={() =>
					void shareProgress({
						title: m.share_lesson_done(),
						subtitle: `${unit?.title ?? m.nav_learn()} · ${score}%`,
						xp: outcome?.goalXp
					})}
			/>
		{/if}
	</div>
</main>

{#if xpFloat > 0}
	<XpFloat amount={xpFloat} />
{/if}

<style>
	@keyframes shake {
		0%,
		100% {
			transform: translateX(0);
		}
		25% {
			transform: translateX(-4px);
		}
		75% {
			transform: translateX(4px);
		}
	}

	@keyframes scale-in {
		0% {
			transform: scale(0.96);
			opacity: 0;
		}
		100% {
			transform: scale(1);
			opacity: 1;
		}
	}

	.animate-shake {
		animation: shake 0.3s ease-in-out;
	}

	.animate-scale-in {
		animation: scale-in 0.25s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.fp-rubric-hint {
		background: var(--fp-jaipur-light);
		color: var(--fp-ink);
		border-radius: var(--fp-r-sm);
		padding: 8px 12px;
		font-size: 0.9375rem;
	}

	.fp-rubric-hint__label {
		font-weight: 700;
		margin-right: 4px;
	}

	.fp-lesson-start-sticky {
		bottom: max(1rem, var(--fp-safe-bottom));
	}
	@media (orientation: landscape) and (max-height: 500px) {
		.fp-lesson-start-sticky {
			position: static;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.animate-shake,
		.animate-scale-in {
			animation: none !important;
			transform: none !important;
		}
	}
</style>
