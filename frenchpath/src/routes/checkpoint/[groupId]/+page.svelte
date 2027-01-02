<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { loadUnit, listUnitSummaries, buildLexiconForUnits } from '$lib/content/loader';
	import type { Lexicon } from '$lib/content/lexicon';
	import { assessmentsRepo, progressRepo, settingsRepo } from '$lib/db';
	import type { CefrLevel, DifficultyTier } from '$lib/db/schema';
	import type { Exercise } from '$lib/content/schema';
	import { recordObjectiveMistake } from '$lib/practice/mistakeCapture';
	import {
		buildCheckpointPool,
		completeGateAssessment,
		gateById,
		MILESTONE_XP_BY_TIER,
		passedAssessmentIds,
		TIER_CONFIG,
		tierConfig
	} from '$lib/assessment/checkpoint';
	import { assessmentIdForGate, gateLockReasonDescriptor } from '$lib/lesson/gates';
	import { formatGateLabel, formatLockReason } from '$lib/i18n/formatters';
	import { getCheckpointCooldownMs } from '$lib/db/repositories/assessments';
	import { gradeExercise, scorePercent, type ExerciseResponse } from '$lib/lesson/engine';
	import ExerciseView from '$lib/lesson/exercises/Exercise.svelte';
	import TierBadge from '$lib/components/TierBadge.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import InfoBanner from '$lib/components/InfoBanner.svelte';
	import ExitGuard from '$lib/components/ExitGuard.svelte';
	import CelebrationOverlay from '$lib/celebration/CelebrationOverlay.svelte';
	import type { CelebrationRequest } from '$lib/celebration/orchestrator';
	import { shareProgress } from '$lib/share/shareCard';
	import * as m from '$lib/paraglide/messages';
	import { createOnceGate } from '$lib/srs/onceGate';

	type Phase =
		'loading' | 'locked' | 'intro' | 'exam' | 'result' | 'error' | 'load-error' | 'cooldown';

	let phase = $state<Phase>('loading');
	let lockReason = $state<string | null>(null);
	let gateId = $state('');
	let tier = $state<DifficultyTier>('regular');
	let exercises = $state<Exercise[]>([]);
	let index = $state(0);
	let correct = $state(0);
	let response = $state<ExerciseResponse | null>(null);
	let submitted = $state(false);
	let result = $state<{ passed: boolean; percent: number; xp: number } | null>(null);
	let celebration = $state<CelebrationRequest | null>(null);
	let reduceMotion = $state(false);
	let celebrationLevel = $state<'full' | 'minimal'>('full');
	let hintsUsed = $state(0);
	let hintText = $state<string | null>(null);
	let hiddenMcq = $state<number[]>([]);
	let cooldownHours = $state(0);
	let lexicon = $state<Lexicon>(new Map());
	let finishError = $state(false);
	let exerciseOrigin = new Map<string, { unitId: string; cefrLevel: CefrLevel }>();

	const current = $derived(exercises[index] ?? null);
	const total = $derived(exercises.length);
	const cfg = $derived(tierConfig(tier));
	const activeGate = $derived(gateId ? (gateById(gateId) ?? null) : null);
	const activeGateLabel = $derived(activeGate ? formatGateLabel(activeGate) : '');

	const CHECKPOINT_XP_RANGE = `${Math.min(...Object.values(TIER_CONFIG).map((c) => c.xp))}–${Math.max(...Object.values(TIER_CONFIG).map((c) => c.xp))}`;
	const MILESTONE_XP_RANGE = `${Math.min(...Object.values(MILESTONE_XP_BY_TIER))}–${Math.max(...Object.values(MILESTONE_XP_BY_TIER))}`;
	const MILESTONE_EVENTS: Record<string, CelebrationRequest['event']> = {
		mA1: 'milestone_a1',
		mA2: 'milestone_a2',
		mB1: 'milestone_b1',
		mB2: 'milestone_b2',
		mC1: 'milestone_c1'
	};

	function hintForExercise(ex: Exercise): string | null {
		if (ex.type === 'cloze' || ex.type === 'dictation') return ex.hint ?? m.checkpoint_hint_vocab();
		if (ex.type === 'mcq') return ex.explanation ?? m.checkpoint_hint_mcq();
		if (ex.type === 'translation') return m.checkpoint_hint_translation();
		return m.checkpoint_hint_default();
	}

	function applyHint() {
		if (!current || hintsUsed >= cfg.maxHints || submitted) return;
		hintsUsed += 1;
		hintText = hintForExercise(current);
		if (current.type === 'mcq') {
			const wrong = current.options
				.map((_, i) => i)
				.filter((i) => i !== current.answerIndex && !hiddenMcq.includes(i));
			if (wrong.length) hiddenMcq = [...hiddenMcq, wrong[0]!];
		}
	}

	async function loadCheckpoint() {
		phase = 'loading';
		try {
			gateId = page.params.groupId ?? '';
			const gate = gateById(gateId);
			if (!gate) {
				phase = 'error';
				return;
			}
			const [settings, allProgress, passed] = await Promise.all([
				settingsRepo.getSettings(),
				progressRepo.getAllProgress(),
				passedAssessmentIds()
			]);
			tier = settings.difficultyTier;
			reduceMotion = settings.reduceMotion;
			celebrationLevel = settings.celebrationLevel;

			const progressById = Object.fromEntries(allProgress.map((p) => [p.lessonId, p]));
			const reason = formatLockReason(
				gateLockReasonDescriptor(
					gateId,
					listUnitSummaries(),
					progressById,
					passed,
					settings.placedLevel
				)
			);
			if (reason) {
				lockReason = reason;
				phase = 'locked';
				return;
			}
			lockReason = null;

			const assessmentId = assessmentIdForGate(gateId);
			const cooldownMs = await getCheckpointCooldownMs(assessmentId);
			if (cooldownMs !== null) {
				cooldownHours = Math.ceil(cooldownMs / 3_600_000);
				phase = 'cooldown';
				return;
			}

			const units = await Promise.all(gate.unitIds.map((id) => loadUnit(id)));
			exerciseOrigin = new Map(
				units.flatMap((u) =>
					u.exercises.map((ex) => [ex.id, { unitId: u.id, cefrLevel: u.cefrLevel }] as const)
				)
			);
			// A failed attempt moves lastFailedAt, so a retry draws new questions; a reload keeps them.
			const stored = await assessmentsRepo.getAssessment(assessmentId);
			exercises = buildCheckpointPool(units, tier, gateId, stored?.lastFailedAt ?? 0);
			lexicon = await buildLexiconForUnits(gate.unitIds, settings.nativeLanguage);
			phase = 'intro';
		} catch {
			phase = 'load-error';
		}
	}

	onMount(() => {
		void loadCheckpoint();
	});

	function start() {
		index = 0;
		correct = 0;
		hintsUsed = 0;
		hintText = null;
		hiddenMcq = [];
		phase = 'exam';
	}

	function submit() {
		if (!current || !response) return;
		submitted = true;
		if (gradeExercise(current, response)) {
			correct += 1;
		} else {
			const origin = exerciseOrigin.get(current.id);
			if (origin) {
				void recordObjectiveMistake({
					source: 'checkpoint',
					unitId: origin.unitId,
					cefrLevel: origin.cefrLevel,
					exercise: current,
					response
				}).catch(() => {});
			}
		}
	}

	// Finishing awaits the XP award; a second tap must not submit the checkpoint twice.
	const finishGate = createOnceGate();
	let finishing = $state(false); // mirrors the gate for the disabled attribute

	// A failed save leaves the answered exam on screen; retrying goes through the same gate.
	// Both pass and failed-attempt writes run in one IndexedDB transaction, so a failed save wrote nothing.
	async function finishNow() {
		try {
			await finishGate.run(async () => {
				finishError = false;
				finishing = true;
				try {
					await finish();
				} finally {
					finishing = false;
				}
			});
		} catch {
			finishError = true;
		}
	}

	function next() {
		if (index + 1 >= total) {
			void finishNow();
			return;
		}
		index += 1;
		response = null;
		submitted = false;
		hintText = null;
		hiddenMcq = [];
	}

	async function finish() {
		const gate = gateById(gateId);
		if (!gate) return;
		const percent = scorePercent(correct, total);
		const outcome = await completeGateAssessment(gate, tier, correct, total);
		result = { passed: outcome.passed, percent, xp: outcome.xpAwarded };
		phase = 'result';
		if (outcome.passed) {
			const event: CelebrationRequest['event'] =
				gate.kind === 'milestone'
					? (MILESTONE_EVENTS[gate.id] ?? 'milestone_a1')
					: 'checkpoint_pass';
			celebration = {
				event,
				title: m.checkpoint_celebration_title({ label: formatGateLabel(gate) }),
				subtitle: m.checkpoint_celebration_subtitle({ percent, xp: outcome.xpAwarded })
			};
		}
	}
</script>

<svelte:head><title>{activeGateLabel || m.checkpoint_start()} · FrenchPath</title></svelte:head>

<ExitGuard
	active={() => phase === 'exam' && (index > 0 || response !== null || submitted)}
	title={m.checkpoint_exit_title()}
	body={m.checkpoint_exit_body()}
	confirmLabel={m.checkpoint_exit_confirm()}
/>

<main class="page-shell">
	<div class="mx-auto w-full max-w-2xl">
		<a
			class="inline-flex min-h-11 items-center text-sm text-muted hover:underline"
			href={resolve('/')}
		>
			{m.common_home()}
		</a>

		{#if phase === 'loading'}
			<h1 class="sr-only">{m.checkpoint_loading()}</h1>
			<p class="mt-6 text-muted" role="status">{m.checkpoint_loading()}</p>
		{:else if phase === 'error'}
			<h1 class="fp-display-md mt-4 text-foreground">{m.checkpoint_unknown()}</h1>
		{:else if phase === 'locked'}
			<div class="surface-card mt-4 p-6 text-center" data-testid="locked">
				<span class="fp-medallion fp-medallion--quiet" aria-hidden="true">
					<Icon name="lock" size={30} />
				</span>
				<h1 class="mt-2 text-lg font-semibold text-foreground">{m.checkpoint_locked_title()}</h1>
				{#if lockReason}
					<p class="mt-1 text-sm text-muted">{lockReason}</p>
				{/if}
				<a class="btn-primary mt-4 inline-block" href={resolve('/')}>{m.common_back_to_path()}</a>
			</div>
		{:else if phase === 'load-error'}
			<h1 class="fp-display-md mt-4 text-foreground">{activeGateLabel || m.checkpoint_start()}</h1>
			<InfoBanner variant="error" role="alert" class="mt-4">
				<p>{m.checkpoint_load_error()}</p>
				<div class="mt-3 flex flex-wrap gap-2">
					<button
						type="button"
						class="btn-primary text-sm"
						data-testid="checkpoint-load-retry"
						onclick={() => void loadCheckpoint()}
					>
						{m.common_retry()}
					</button>
					<a class="btn-secondary inline-flex items-center text-sm" href={resolve('/')}>
						{m.common_back_to_path()}
					</a>
				</div>
			</InfoBanner>
		{:else if phase === 'cooldown'}
			<h1 class="fp-display-md mt-4 text-foreground">{activeGateLabel}</h1>
			<p class="mt-3 text-muted" role="alert" data-testid="checkpoint-cooldown">
				{m.checkpoint_cooldown({ hours: cooldownHours })}
			</p>
			<a class="btn-secondary mt-4 inline-block" href={resolve('/')}>{m.common_back_to_path()}</a>
		{:else if phase === 'intro'}
			{#if activeGate}
				<h1 class="fp-display-md mt-4 text-balance">{activeGateLabel}</h1>
				<p class="mt-2 text-muted">{m.checkpoint_intro_desc()}</p>
				<div class="mt-4 flex items-center gap-2">
					<TierBadge {tier} />
					<span class="text-sm text-muted">
						{m.checkpoint_questions_to_pass({
							count: cfg.questionCount,
							percent: cfg.passPercent
						})}
					</span>
				</div>
				<ul class="mt-4 list-inside list-disc text-sm text-muted">
					<li>{m.checkpoint_hints_available({ count: cfg.maxHints })}</li>
					<li>
						{m.checkpoint_xp_first_pass({
							range: activeGate.kind === 'milestone' ? MILESTONE_XP_RANGE : CHECKPOINT_XP_RANGE
						})}
					</li>
				</ul>
				<button
					type="button"
					class="btn-primary mt-6 w-full"
					data-testid="checkpoint-start"
					onclick={start}
				>
					{m.checkpoint_start()}
				</button>
			{/if}
		{:else if phase === 'exam' && current}
			<h1 class="sr-only">{activeGateLabel}</h1>
			<p class="mt-4 text-sm text-muted">
				{m.checkpoint_question_label()} <span class="fp-figure">{index + 1} / {total}</span>
				{#if cfg.maxHints > 0}
					· {m.checkpoint_hints_label()} <span class="fp-figure">{hintsUsed}/{cfg.maxHints}</span>
				{/if}
			</p>
			{#if cfg.maxHints > hintsUsed}
				<button
					type="button"
					class="btn-secondary mt-2 text-sm"
					data-testid="checkpoint-hint"
					onclick={applyHint}
				>
					{m.checkpoint_hint()}
				</button>
			{/if}
			<div class="mt-4">
				{#key `${index}:${current.id}`}
					<ExerciseView
						exercise={current}
						bind:response
						{submitted}
						{hintText}
						hiddenMcqIndices={hiddenMcq}
						{lexicon}
					/>
				{/key}
			</div>
			{#if !submitted}
				<div class="fp-study-actions">
					<button
						type="button"
						class="btn-primary w-full"
						disabled={!response}
						data-testid="checkpoint-check"
						onclick={submit}
					>
						{m.lesson_check()}
					</button>
				</div>
			{:else}
				<div class="fp-study-actions">
					<button
						type="button"
						class="btn-primary w-full"
						data-testid="checkpoint-continue"
						disabled={finishing}
						onclick={next}
					>
						{index + 1 >= total ? m.lesson_finish() : m.lesson_continue()}
					</button>
				</div>
				{#if finishError}
					<InfoBanner variant="error" role="alert" class="mt-4">
						<p>{m.checkpoint_save_error()}</p>
						<button
							type="button"
							class="btn-secondary mt-3 text-sm"
							disabled={finishing}
							onclick={() => void finishNow()}
						>
							{m.common_retry()}
						</button>
					</InfoBanner>
				{/if}
			{/if}
		{:else if phase === 'result' && result}
			<h1 class="fp-display-md mt-4 text-balance">
				{result.passed ? m.checkpoint_passed() : m.checkpoint_not_yet()}
			</h1>
			<p class="mt-2 text-muted">{m.checkpoint_score({ percent: result.percent })}</p>
			{#if result.passed}
				<p class="fp-figure font-semibold" style="color: var(--fp-saffron-text)">+{result.xp} XP</p>
				<button
					type="button"
					class="btn-secondary mt-4 w-full"
					onclick={() =>
						void shareProgress({
							title: m.checkpoint_share_title(),
							subtitle: m.checkpoint_share_subtitle({ label: activeGateLabel || gateId }),
							xp: result?.xp
						})}
				>
					{m.share_progress()}
				</button>
			{/if}
			<a class="btn-primary mt-4 block w-full text-center" href={resolve('/')}>
				{m.common_back_to_path()}
			</a>
		{/if}
	</div>
</main>

<CelebrationOverlay
	request={celebration}
	{celebrationLevel}
	{reduceMotion}
	onDismiss={() => (celebration = null)}
/>
