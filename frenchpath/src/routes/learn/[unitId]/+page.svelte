<script lang="ts">
	import { page } from '$app/state';
	import ExitGuard from '$lib/components/ExitGuard.svelte';
	import { tick } from 'svelte';
	import { tapHaptic } from '$lib/platform/haptics';
	import { loadUnit, listUnitSummaries, buildLessonLexicon } from '$lib/content/loader';
	import type { Unit } from '$lib/content/schema';
	import type { Lexicon } from '$lib/content/lexicon';
	import { gradeExercise, scorePercent, type ExerciseResponse } from '$lib/lesson/engine';
	import { evaluateRubric, type RubricHint } from '$lib/lesson/rubric';
	import { recordObjectiveMistake } from '$lib/practice/mistakeCapture';
	import { completeLesson, type CompleteOutcome } from '$lib/lesson/complete';
	import { computeUnitStates, isUnitLocked, pickCurrentUnitId } from '$lib/lesson/progression';
	import {
		availableGates,
		lockReasonDescriptorForUnit,
		type GateDefinition
	} from '$lib/lesson/gates';
	import { formatLockReason } from '$lib/i18n/formatters';
	import { passedAssessmentIds } from '$lib/assessment/checkpoint';
	import XpFloat from '$lib/components/XpFloat.svelte';
	import { progressRepo, settingsRepo } from '$lib/db';
	import type { ConfidenceSnapshot, NativeLanguage } from '$lib/db/schema';
	import { ensurePersistence } from '$lib/pwa/persist';
	import { shareProgress } from '$lib/share/shareCard';
	import Exercise from '$lib/lesson/exercises/Exercise.svelte';
	import LessonShell from '$lib/components/LessonShell.svelte';
	import ExerciseChrome from '$lib/components/ExerciseChrome.svelte';
	import LessonComplete from '$lib/components/LessonComplete.svelte';
	import LessonStatusStage from '$lib/lesson/LessonStatusStage.svelte';
	import LessonIntroStage from '$lib/lesson/LessonIntroStage.svelte';
	import LessonBridgeQuiz from '$lib/lesson/LessonBridgeQuiz.svelte';
	import InfoBanner from '$lib/components/InfoBanner.svelte';
	import CharacterLeo from '$lib/components/CharacterLeo.svelte';
	import CharacterMira from '$lib/components/CharacterMira.svelte';
	import { fly, fade } from 'svelte/transition';
	import * as m from '$lib/paraglide/messages';
	import { createOnceGate } from '$lib/srs/onceGate';
	import { refreshDueCount } from '$lib/shell/chrome.svelte';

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
	let showConfidencePulse = $state(false);
	let confidenceAnswered = $state(false);
	let pendingAdvance = $state(false);
	let lockReason = $state<string | null>(null);
	let lexicon = $state<Lexicon>(new Map());
	let hintsUsed = $state(0);
	let hintText = $state<string | null>(null);
	let rubricHints = $state<RubricHint[]>([]);
	const MAX_LESSON_HINTS = 2;
	let loadSeq = 0;
	let lessonStartedAt = 0;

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
	let exitGuard = $state<ExitGuard | null>(null);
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
		}
	}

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
		if (!correct && unit) {
			void recordObjectiveMistake({
				source: 'lesson',
				unitId: unit.id,
				cefrLevel: unit.cefrLevel,
				exercise: current,
				response,
				rubricRuleIds: rubricHints.map((h) => h.ruleId)
			}).catch(() => {});
		}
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

	const advanceGate = createOnceGate();
	let advancing = $state(false);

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
			await ensurePersistence().catch(() => false);
			void refreshDueCount();
			phase = 'finished';
			xpFloat = outcome.goalXp;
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
				await settingsRepo.updateSettings((current) => ({
					confidenceSnapshots: [
						...(current.confidenceSnapshots ?? []),
						{ unitId, index, choice }
					].slice(-20)
				}));
			}
		} catch {
			// Best-effort reflection pulse: never trap the learner mid-lesson if storage rejects.
		} finally {
			await dismissConfidence();
		}
	}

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
		{#if phase === 'loading' || phase === 'error' || phase === 'locked'}
			<LessonStatusStage
				status={phase}
				{lockReason}
				onRetry={() => {
					const unitId = page.params.unitId;
					if (unitId) void loadLesson(unitId);
				}}
			/>
		{:else if phase === 'intro' && unit}
			<LessonIntroStage
				{unit}
				{lexicon}
				{nativeLanguage}
				{showFrenchTips}
				totalExercises={total}
				onStart={() => {
					if (unit?.bridge?.quiz) {
						phase = 'bridge-quiz';
					} else {
						phase = 'exercise';
						focusCurrentExercise();
					}
				}}
			/>
		{:else if phase === 'bridge-quiz' && unit?.bridge?.quiz}
			<LessonBridgeQuiz
				unitId={unit.id}
				quiz={unit.bridge.quiz}
				onContinue={() => {
					phase = 'exercise';
					focusCurrentExercise();
				}}
			/>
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
							<div class="fp-study-actions">
								<button
									type="submit"
									class="btn-primary w-full"
									data-testid="continue"
									disabled={advancing}
								>
									{index + 1 < total ? m.lesson_continue() : m.lesson_finish()}
								</button>
							</div>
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
							<div class="fp-study-actions">
								<button
									type="submit"
									class="btn-primary w-full"
									data-testid="check"
									disabled={response === null}
								>
									{m.lesson_check()}
								</button>
							</div>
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

	@media (prefers-reduced-motion: reduce) {
		.animate-shake,
		.animate-scale-in {
			animation: none !important;
			transform: none !important;
		}
	}
</style>
