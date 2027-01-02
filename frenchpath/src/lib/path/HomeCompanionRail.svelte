<script lang="ts">
	import { resolve } from '$app/paths';
	import type { SkillProfileRecord } from '$lib/db/schema';
	import type { DailyGoal } from '$lib/gamification/activity';
	import DailyRitual from '$lib/components/DailyRitual.svelte';
	import CharacterCoco from '$lib/components/CharacterCoco.svelte';
	import WeakSkillChips from '$lib/components/WeakSkillChips.svelte';
	import CoachTip from '$lib/components/CoachTip.svelte';
	import InstallAppBanner from '$lib/components/InstallAppBanner.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import * as m from '$lib/paraglide/messages';

	let {
		ritual,
		goal,
		goalPercent,
		cocoLevel,
		cocoXpPercent,
		reduceMotion,
		nextReviewIn,
		skillProfiles,
		adaptiveTip,
		a2Completed,
		b1Completed,
		b2Completed,
		c1ExamUnlocked
	}: {
		ritual: 'morning' | 'afternoon' | 'evening';
		goal: DailyGoal;
		goalPercent: number;
		cocoLevel: number;
		cocoXpPercent: number;
		reduceMotion: boolean;
		nextReviewIn: string | null;
		skillProfiles: SkillProfileRecord[];
		adaptiveTip: string | null;
		a2Completed: boolean;
		b1Completed: boolean;
		b2Completed: boolean;
		c1ExamUnlocked: boolean;
	} = $props();
</script>

<div class="fp-home-companion order-2">
	<div class="fp-home-ritual">
		<DailyRitual {ritual} />
	</div>

	<section
		class="surface-card space-y-4 p-4"
		aria-label={m.home_daily_goal()}
		data-testid="home-companion-card"
	>
		<div class="flex items-center gap-4">
			<div
				class="fp-goal-ring"
				style="--pct:{goalPercent}%"
				role="progressbar"
				aria-label={m.home_daily_goal()}
				aria-valuenow={goal.xp}
				aria-valuemin="0"
				aria-valuemax={goal.goal}
			>
				<span class="fp-goal-ring-value fp-serif">{goal.xp}</span>
			</div>
			<div class="min-w-0">
				<h2 class="fp-serif text-[17px] font-semibold text-foreground">
					{m.home_daily_goal()}
				</h2>
				<p class="fp-figure mt-0.5 text-xs text-muted" data-testid="daily-goal">
					{goal.xp} / {goal.goal} XP {goal.met ? '✓' : ''}
				</p>
			</div>
		</div>

		<div class="flex items-center gap-3 border-t border-border pt-3">
			<CharacterCoco size="sm" animate={!reduceMotion} level={cocoLevel} />
			<div class="min-w-0 flex-1">
				<p class="fp-serif text-sm text-foreground">
					{m.home_coco_level({ level: String(cocoLevel) })}
				</p>
				<div class="fp-progress-bar mt-1.5">
					<div
						class="fp-progress-fill"
						role="progressbar"
						aria-label={m.home_coco_level({ level: String(cocoLevel) })}
						aria-valuenow={Math.round(cocoXpPercent)}
						aria-valuemin={0}
						aria-valuemax={100}
						style="width:{cocoXpPercent}%"
					></div>
				</div>
			</div>
		</div>
	</section>

	{#if nextReviewIn}
		<p class="text-sm text-muted" data-testid="next-review">
			{m.home_next_review({ time: nextReviewIn })}
		</p>
	{/if}

	<WeakSkillChips initialProfiles={skillProfiles} />

	{#if adaptiveTip}
		<CoachTip tip={adaptiveTip} />
	{/if}

	<InstallAppBanner />

	<a
		href={resolve('/lexicon')}
		class="surface-card flex min-h-11 items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-foreground transition hover:border-primary/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]"
		data-testid="home-lexicon-link"
	>
		<span class="inline-flex items-center gap-2.5">
			<Icon name="cards" size={16} class="shrink-0 text-primary" />
			{m.lexicon_open_link()}
		</span>
		<Icon name="chevron-right" size={16} class="shrink-0 text-muted" />
	</a>

	{#if a2Completed || b1Completed || b2Completed || c1ExamUnlocked}
		<section class="surface-card p-4" aria-label={m.home_mock_exams()}>
			<h2 class="fp-serif mb-2 text-sm font-semibold">{m.home_mock_exams()}</h2>
			<div class="space-y-2">
				{#if a2Completed}
					<a
						href={resolve('/exam/delf-a2')}
						class="flex min-h-11 items-center justify-between rounded-lg border border-primary/30 px-3 py-2 text-sm font-semibold text-primary transition hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]"
						data-testid="delf-card"
					>
						<span class="inline-flex items-center gap-2">
							<Icon name="award" size={16} class="shrink-0" />
							{m.delf_title()}
						</span>
						<Icon name="chevron-right" size={16} />
					</a>
				{/if}
				{#if b1Completed}
					<a
						href={resolve('/exam/delf-b1')}
						class="flex min-h-11 items-center justify-between rounded-lg border border-primary/30 px-3 py-2 text-sm font-semibold text-primary transition hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]"
						data-testid="delf-b1-card"
					>
						<span class="inline-flex items-center gap-2">
							<Icon name="award" size={16} class="shrink-0" />
							{m.home_mock_exam_label({ exam: 'DELF B1' })}
						</span>
						<Icon name="chevron-right" size={16} />
					</a>
				{/if}
				{#if b2Completed}
					<a
						href={resolve('/exam/delf-b2')}
						class="flex min-h-11 items-center justify-between rounded-lg border border-primary/30 px-3 py-2 text-sm font-semibold text-primary transition hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]"
						data-testid="delf-b2-card"
					>
						<span class="inline-flex items-center gap-2">
							<Icon name="award" size={16} class="shrink-0" />
							{m.home_mock_exam_label({ exam: 'DELF B2' })}
						</span>
						<Icon name="chevron-right" size={16} />
					</a>
				{/if}
				{#if c1ExamUnlocked}
					<a
						href={resolve('/exam/dalf-c1')}
						class="flex min-h-11 items-center justify-between rounded-lg border border-primary/30 px-3 py-2 text-sm font-semibold text-primary transition hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]"
						data-testid="dalf-c1-card"
					>
						<span class="inline-flex items-center gap-2">
							<Icon name="award" size={16} class="shrink-0" />
							{m.home_mock_exam_label({ exam: 'DALF C1' })}
						</span>
						<Icon name="chevron-right" size={16} />
					</a>
				{/if}
			</div>
		</section>
	{/if}
</div>

<style>
	.fp-home-companion {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		min-width: 0;
	}
	/* 768–1179px (tablets & compact laptops): full-width 6-city VoyageMap above a balanced 2-col companion bento. */
	@media (min-width: 768px) and (max-width: 1179px) {
		.fp-home-companion {
			display: grid;
			grid-template-columns: repeat(2, minmax(0, 1fr));
			align-items: start;
			gap: 1rem;
		}
		.fp-home-ritual {
			grid-column: 1 / -1;
		}
	}
	/* >=1180px (wide laptops, desktops, ultrawides): companion column sits left of VoyageMap. */
	@media (min-width: 1180px) and (min-height: 501px) {
		.fp-home-companion {
			order: 1;
		}
	}
</style>
