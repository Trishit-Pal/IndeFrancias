<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { resolve } from '$app/paths';
	import * as m from '$lib/paraglide/messages';
	import type { MockExam, ExamSkill } from '$lib/exam/types';
	import { gradeExercise, type ExerciseResponse } from '$lib/lesson/engine';
	import {
		scoreExam,
		objectiveSkillScore,
		productiveSkillScore,
		type ExamResult
	} from '$lib/exam/score';
	import { completeMockExam } from '$lib/exam/completeExam';
	import { passedAssessmentIds } from '$lib/assessment/checkpoint';
	import { examRequiredLevel, isExamSlugUnlocked } from '$lib/lesson/gates';
	import { settingsRepo } from '$lib/db';
	import CelebrationOverlay from '$lib/celebration/CelebrationOverlay.svelte';
	import type { CelebrationRequest } from '$lib/celebration/orchestrator';
	import { shareProgress } from '$lib/share/shareCard';
	import Exercise from '$lib/lesson/exercises/Exercise.svelte';
	import ExamHeader from '$lib/exam/ExamHeader.svelte';
	import InfoBanner from '$lib/components/InfoBanner.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import ExitGuard from '$lib/components/ExitGuard.svelte';
	import { formatExamSkill } from '$lib/i18n/formatters';

	let {
		exam,
		assessmentId,
		assessmentSlug
	}: {
		exam: MockExam;
		assessmentId: string;
		assessmentSlug: string;
	} = $props();

	const sections = $derived(exam.sections);

	// Formal exam identity for the header (DELF/DALF + CEFR level).
	const examName = $derived(assessmentSlug.startsWith('dalf') ? 'DALF' : 'DELF');
	const examEyebrow = $derived(
		examName === 'DALF'
			? 'Diplôme approfondi de langue française'
			: "Diplôme d'études en langue française"
	);
	const examLevel = $derived(assessmentSlug.replace(/^d[ae]lf-/, '').toUpperCase());
	const EXAM_SECONDS = 45 * 60;

	let phase = $state<'loading' | 'load-error' | 'locked' | 'intro' | 'section' | 'result'>(
		'loading'
	);
	let destroyed = false;
	let sectionIndex = $state(0);
	let perSkill = $state<Record<ExamSkill, number>>({
		listening: 0,
		reading: 0,
		writing: 0,
		speaking: 0
	});
	let result = $state<ExamResult | null>(null);
	let celebration = $state<CelebrationRequest | null>(null);
	let reduceMotion = $state(false);
	let celebrationLevel = $state<'full' | 'minimal'>('full');
	let xpAwarded = $state(0);
	let saveError = $state(false);
	let saving = $state(false);
	let saved = $state(false);
	let examStartedAt = 0;

	let itemIndex = $state(0);
	let response = $state<ExerciseResponse | null>(null);
	let submitted = $state(false);
	let correctInSection = $state(0);

	let modelShown = $state(false);
	let checkedRubric = $state<boolean[]>([]);

	const section = $derived(sections[sectionIndex]);
	const isObjective = $derived(section && 'items' in section);
	const objItem = $derived(section && 'items' in section ? section.items[itemIndex] : null);

	async function loadExam() {
		phase = 'loading';
		try {
			const [settings, passed] = await Promise.all([
				settingsRepo.getSettings(),
				passedAssessmentIds()
			]);
			if (destroyed) return;
			reduceMotion = settings.reduceMotion;
			celebrationLevel = settings.celebrationLevel;
			if (!isExamSlugUnlocked(assessmentSlug, passed, settings.placedLevel)) {
				phase = 'locked';
				return;
			}
			document.body.classList.add('fp-exam-mode');
			phase = 'intro';
		} catch {
			if (!destroyed) phase = 'load-error';
		}
	}

	onMount(() => {
		void loadExam();
	});

	onDestroy(() => {
		destroyed = true;
		if (typeof document !== 'undefined') document.body.classList.remove('fp-exam-mode');
	});

	function resetSubState() {
		itemIndex = 0;
		response = null;
		submitted = false;
		correctInSection = 0;
		modelShown = false;
		checkedRubric = [];
	}

	async function nextSection(skillScore: number) {
		if (section) perSkill = { ...perSkill, [section.skill]: skillScore };
		if (sectionIndex + 1 < sections.length) {
			sectionIndex += 1;
			resetSubState();
		} else {
			await finishExam();
		}
	}

	// Time is up: score what was answered in the current section (unanswered items count wrong),
	// then finish without advancing. A repeat or late call finds phase !== 'section' and does nothing.
	function expireExam() {
		if (phase !== 'section' || !section) return;
		const skillScore =
			'items' in section
				? objectiveSkillScore(correctInSection, section.items.length)
				: productiveSkillScore(checkedRubric.filter(Boolean).length);
		perSkill = { ...perSkill, [section.skill]: skillScore };
		void finishExam();
	}

	async function finishExam() {
		result = scoreExam(perSkill);
		phase = 'result';
		await saveResult();
	}

	// The result is shown at once; saving it can fail (disk full) and is safe to retry:
	// completeMockExam runs in one atomic transaction and never awards the same exam twice.
	async function saveResult() {
		const scored = result;
		if (!scored || saving) return;
		saving = true;
		saved = false;
		saveError = false;
		try {
			const durationMs = examStartedAt > 0 ? Date.now() - examStartedAt : 0;
			const outcome = await completeMockExam({
				assessmentId,
				assessmentSlug,
				result: scored,
				durationMs
			});
			saved = true;
			xpAwarded = outcome.xp;
			if (outcome.awarded) {
				celebration = {
					event: 'delf_pass',
					title: m.exam_pass(),
					subtitle: `${scored.total}/100 · +${outcome.xp} XP`
				};
			}
		} catch {
			saveError = true;
		} finally {
			saving = false;
		}
	}

	function checkItem() {
		if (!objItem || !response) return;
		if (gradeExercise(objItem, response)) correctInSection += 1;
		submitted = true;
	}

	function advanceObjective() {
		if (!section || !('items' in section)) return;
		if (itemIndex + 1 < section.items.length) {
			itemIndex += 1;
			response = null;
			submitted = false;
		} else {
			void nextSection(objectiveSkillScore(correctInSection, section.items.length));
		}
	}

	function submitProductive() {
		const rating = checkedRubric.filter(Boolean).length;
		void nextSection(productiveSkillScore(rating));
	}
</script>

<svelte:head><title>{exam.title} · FrenchPath</title></svelte:head>

<!-- The timer is running for the whole section phase: any departure would discard the attempt. -->
<ExitGuard
	active={() => phase === 'section'}
	title={m.exam_exit_title()}
	body={m.exam_exit_body()}
	confirmLabel={m.exam_exit_confirm()}
/>

<main class="page-shell">
	<div
		class="mx-auto w-full {phase === 'section' &&
		((isObjective && objItem?.type === 'reading') || Boolean(section && 'prompt' in section))
			? 'max-w-4xl'
			: 'max-w-2xl'}"
	>
		<a
			class="inline-flex min-h-11 items-center text-sm text-muted hover:underline"
			href={resolve('/')}
		>
			{m.common_home()}
		</a>

		<ExamHeader
			eyebrow={examEyebrow}
			{examName}
			{examLevel}
			activeSection={phase === 'section'}
			totalSeconds={EXAM_SECONDS}
			onExpire={expireExam}
		/>

		{#if phase === 'loading'}
			<p class="mt-6 text-muted" role="status">{m.common_loading()}</p>
		{:else if phase === 'load-error'}
			<InfoBanner variant="error" role="alert" class="mt-4">
				<p>{m.home_load_error()}</p>
				<div class="mt-3 flex flex-wrap gap-2">
					<button type="button" class="btn-secondary text-sm" onclick={() => void loadExam()}>
						{m.common_retry()}
					</button>
					<a class="btn-secondary text-sm" href={resolve('/')}>{m.common_back_to_path()}</a>
				</div>
			</InfoBanner>
		{:else if phase === 'locked'}
			<div class="surface-card mt-4 p-6 text-center" data-testid="locked">
				<span class="fp-medallion fp-medallion--quiet" aria-hidden="true">
					<Icon name="lock" size={30} />
				</span>
				<p class="mt-2 font-semibold text-foreground">{m.exam_locked_title()}</p>
				<p class="mt-1 text-sm text-muted">
					{m.exam_locked_desc({ level: examRequiredLevel(assessmentSlug) })}
				</p>
				<a class="btn-primary mt-4 inline-block" href={resolve('/')}>{m.common_back_to_path()}</a>
			</div>
		{:else if phase === 'intro'}
			<p class="mt-4 text-muted">{m.exam_intro_desc()}</p>
			<ul class="mt-4 list-inside list-disc space-y-1 text-sm text-muted">
				{#each sections as s (s.skill)}
					<li lang="fr">{s.title}</li>
				{/each}
			</ul>
			<button
				type="button"
				class="btn-primary mt-6 w-full"
				data-testid="start-exam"
				onclick={() => {
					examStartedAt = Date.now();
					phase = 'section';
				}}
			>
				{m.exam_start()}
			</button>
		{:else if phase === 'section' && section}
			<p class="fp-eyebrow mt-2 text-primary">
				{m.exam_section_progress({
					current: String(sectionIndex + 1),
					total: String(sections.length)
				})} · {formatExamSkill(section.skill)}
			</p>
			<h2 class="mt-1 text-xl font-bold text-foreground">{section.title}</h2>
			<p class="mt-1 text-sm text-muted">{section.instructions}</p>

			{#if isObjective && objItem}
				<p class="mt-4 mb-2 text-sm text-muted">
					<span class="fp-figure">
						{m.exam_question_progress({
							current: String(itemIndex + 1),
							total: String('items' in section ? section.items.length : 0)
						})}
					</span>
				</p>
				{#key objItem.id}
					<Exercise exercise={objItem} bind:response {submitted} lexicon={new Map()} />
				{/key}
				{#if submitted}
					<div class="fp-study-actions">
						<button
							type="button"
							class="btn-primary w-full"
							data-testid="exam-continue"
							onclick={advanceObjective}
						>
							{m.exam_continue()}
						</button>
					</div>
				{:else}
					<div class="fp-study-actions">
						<button
							type="button"
							class="btn-primary w-full"
							data-testid="exam-check"
							disabled={response === null}
							onclick={checkItem}
						>
							{m.exam_check()}
						</button>
					</div>
				{/if}
			{:else if section && 'prompt' in section}
				<div class="fp-exam-productive mt-4 space-y-4">
					<div class="fp-exam-prompt-pane space-y-3">
						<p class="surface-card bg-subtle p-4 text-foreground">{section.prompt}</p>
						<button
							type="button"
							class="btn-secondary text-sm"
							onclick={() => (modelShown = !modelShown)}
						>
							{modelShown ? m.exam_hide_model() : m.exam_show_model()}
						</button>
						{#if modelShown}
							<p class="feedback-correct rounded-lg p-3 text-sm italic">{section.modelAnswer}</p>
						{/if}
					</div>
					<div class="fp-exam-work-pane min-w-0 space-y-4">
						<textarea
							name="exam-response"
							autocomplete="off"
							class="field-input"
							rows="6"
							placeholder={m.exam_notes_placeholder()}
							aria-label={m.productive_response_label()}></textarea>
						<fieldset>
							<legend class="text-sm font-semibold text-foreground">{m.exam_self_assess()}</legend>
							<div class="mt-2 space-y-2">
								{#each section.rubric as item, i (i)}
									<label class="flex min-h-11 items-start gap-3 py-2.5 text-sm text-foreground">
										<input
											type="checkbox"
											class="h-5 w-5 shrink-0 accent-primary"
											bind:checked={checkedRubric[i]}
										/>
										{item}
									</label>
								{/each}
							</div>
						</fieldset>
						<div class="fp-study-actions">
							<button
								type="button"
								class="btn-primary w-full"
								data-testid="exam-submit-section"
								onclick={submitProductive}
							>
								{m.exam_submit_section()}
							</button>
						</div>
					</div>
				</div>
			{/if}
		{:else if phase === 'result' && result}
			{#if saveError}
				<InfoBanner variant="error" role="alert" class="mt-4">
					<p>{m.save_failed_banner()}</p>
					<button
						type="button"
						class="btn-secondary mt-3 text-sm"
						onclick={() => void saveResult()}
					>
						{m.common_retry()}
					</button>
				</InfoBanner>
			{/if}
			<div
				class="surface-card mt-4 p-6"
				data-testid="exam-result"
				data-saved={saved ? 'true' : undefined}
				aria-busy={saving}
			>
				<p class="text-center">
					<span
						class="fp-medallion {result.passed ? '' : 'fp-medallion--quiet'}"
						aria-hidden="true"
					>
						<Icon name={result.passed ? 'check' : 'cards'} size={34} />
					</span>
				</p>
				<h2 class="fp-display-md mt-2 text-center text-balance text-foreground">
					<span class="fp-figure">{result.total} / 100</span> — {result.passed
						? m.exam_pass()
						: m.exam_not_yet()}
				</h2>
				<div class="mt-3 flex justify-center">
					{#if result.passed}
						<span class="fp-admis-stamp" lang="fr" translate="no">ADMIS</span>
					{:else}
						<span class="fp-recale-stamp" lang="fr" translate="no">RECALÉ</span>
					{/if}
				</div>
				{#if result.passed && xpAwarded > 0}
					<p
						class="fp-figure mt-1 text-center text-sm font-medium"
						style="color: var(--fp-saffron-text)"
					>
						+{xpAwarded} XP
					</p>
				{/if}
				{#if result.eliminated && !result.passed}
					<p class="mt-1 text-center text-sm" style="color: var(--fp-error)">
						{m.exam_eliminated()}
					</p>
				{/if}
				<ul class="mt-5 space-y-3">
					{#each Object.entries(result.perSkill) as [skill, score] (skill)}
						<li data-testid="exam-skill-score" data-skill={skill}>
							<div class="flex justify-between text-sm">
								<span class="text-foreground">{formatExamSkill(skill as ExamSkill)}</span>
								<span
									class="fp-figure"
									style="color: {score < 5 ? 'var(--fp-error)' : 'var(--fp-muted)'}"
								>
									{score} / 25
								</span>
							</div>
							<div class="mt-1 h-2 overflow-hidden rounded-full bg-subtle">
								<div
									class="h-full rounded-full"
									style="width: {(score / 25) * 100}%; background: {score < 5
										? 'var(--fp-error)'
										: 'var(--fp-primary)'}"
								></div>
							</div>
						</li>
					{/each}
				</ul>
				{#if result.passed}
					<button
						type="button"
						class="btn-secondary mt-6 w-full"
						data-testid="share-exam"
						onclick={() =>
							void shareProgress({
								title: `FrenchPath ${exam.title}`,
								subtitle: m.share_exam_score({ score: String(result?.total ?? 0) }),
								milestone: m.share_exam_passed({ exam: exam.title })
							})}
					>
						{m.share_progress()}
					</button>
				{/if}
				<a class="btn-primary mt-4 block text-center" href={resolve('/')}>
					{m.common_back_to_path()}
				</a>
			</div>
		{/if}
	</div>
</main>

<CelebrationOverlay
	request={celebration}
	{celebrationLevel}
	{reduceMotion}
	onDismiss={() => (celebration = null)}
/>

<style>
	@media (min-width: 1024px) and (min-height: 501px) {
		.fp-exam-productive {
			display: grid;
			grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
			align-items: start;
			gap: 1.5rem;
		}
		.fp-exam-productive > :global(* + *) {
			margin-top: 0;
		}
		.fp-exam-prompt-pane {
			position: sticky;
			top: calc(var(--fp-header-h) + 1rem);
		}
	}
</style>
