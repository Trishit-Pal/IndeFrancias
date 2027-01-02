<script lang="ts">
	import { resolve } from '$app/paths';
	import { BETA_LEVELS, type UnitSummary } from '$lib/content/schema';
	import type { LessonStatus } from '$lib/db/schema';
	import * as m from '$lib/paraglide/messages';
	import Icon from '$lib/components/Icon.svelte';
	import InfoBanner from '$lib/components/InfoBanner.svelte';
	import type { UnitLegGroup } from './legGroups';
	import CityGlyph, { type CityGlyphKey } from './CityGlyph.svelte';

	let {
		viewedBand,
		activeCityName,
		viewingOther,
		viewedGroups,
		viewedAllLocked,
		states,
		lockReasons,
		currentUnitId,
		reduceMotion,
		onReturnActive
	}: {
		viewedBand: {
			level: 'A1' | 'A2' | 'B1' | 'B2' | 'C1';
			city: { city: string; glyph: CityGlyphKey };
			units: UnitSummary[];
		};
		activeCityName: string | null;
		viewingOther: boolean;
		viewedGroups: UnitLegGroup[];
		viewedAllLocked: boolean;
		states: Map<string, LessonStatus>;
		lockReasons: Map<string, string | null>;
		currentUnitId: string | undefined;
		reduceMotion: boolean;
		onReturnActive: () => void;
	} = $props();

	function unitStatus(id: string): LessonStatus {
		return states.get(id) ?? 'locked';
	}
</script>

<div class="fp-voyage-leg" data-testid="voyage-leg">
	<div class="fp-voyage-leg-head">
		<p class="fp-voyage-leg-label">
			<CityGlyph glyph={viewedBand.city.glyph} class="fp-leg-glyph" />
			<span>{viewedBand.city.city} · {viewedBand.level}</span>
			{#if BETA_LEVELS.has(viewedBand.level)}<span class="fp-beta-badge">
					{m.beta_badge()}
				</span>{/if}
		</p>
		{#if viewingOther && activeCityName}
			<button
				type="button"
				class="btn-secondary min-h-11 px-3 py-1.5 text-xs"
				data-testid="voyage-return-active"
				onclick={onReturnActive}
			>
				{m.voyage_back_to_current({ city: activeCityName })}
			</button>
		{/if}
	</div>

	{#if viewedAllLocked}
		<InfoBanner variant="note" class="mb-3 text-xs" data-testid="voyage-city-locked-note">
			{m.voyage_city_locked_note({ city: viewedBand.city.city })}
		</InfoBanner>
	{/if}

	{#snippet unitList(list: UnitSummary[], hideReasons: boolean)}
		<ul class="fp-lesson-nodes">
			{#each list as unit (unit.id)}
				{@const st = unitStatus(unit.id)}
				{@const isCur = unit.id === currentUnitId}
				<li class="min-w-0">
					<a
						href={st !== 'locked' ? resolve('/learn/[unitId]', { unitId: unit.id }) : undefined}
						class="fp-lesson-node"
						class:fp-lesson-node--done={st === 'completed'}
						class:fp-lesson-node--current={isCur}
						class:fp-lesson-node--locked={st === 'locked'}
						class:fp-pulse={isCur && !reduceMotion}
						data-testid="unit-card"
						aria-label={st === 'locked'
							? `${unit.title} – ${m.voyage_locked()}. ${lockReasons.get(unit.id) ?? ''}`
							: `${unit.title} – ${st === 'completed' ? m.voyage_done() : m.voyage_available()}`}
					>
						<span class="fp-lesson-node-icon" aria-hidden="true">
							{#if st === 'completed'}<Icon name="check" size={14} /><span class="sr-only">
									✓
								</span>{:else if isCur}<Icon name="play" size={14} />{:else}<Icon
									name="lock"
									size={14}
								/>{/if}
						</span>
						<span class="fp-lesson-node-text">
							<span class="fp-lesson-node-title">{unit.title}</span>
							{#if st === 'locked' && !hideReasons}
								<span class="fp-lesson-node-reason">
									{lockReasons.get(unit.id) ?? m.voyage_locked()}
								</span>
							{/if}
						</span>
					</a>
				</li>
			{/each}
		</ul>
	{/snippet}

	{#if viewedGroups.length <= 1}
		{@render unitList(viewedBand.units, viewedAllLocked)}
	{:else}
		<div class="fp-leg-groups">
			{#each viewedGroups as group (group.id)}
				{@const groupLocked = group.lockReason !== null}
				<details class="fp-leg-group" open={group.openByDefault} data-testid="voyage-leg-group">
					<summary class="fp-leg-group-summary">
						<span class="fp-leg-group-heading">
							<span class="fp-leg-group-title">
								{m.voyage_leg_units({
									start: String(group.fromOrder),
									end: String(group.toOrder)
								})}
							</span>
							{#if groupLocked && !viewedAllLocked && group.lockReason}
								<span class="fp-leg-group-reason">{group.lockReason}</span>
							{/if}
						</span>
						<span class="fp-leg-group-meta">
							{#if groupLocked}<Icon name="lock" size={13} />{/if}
							<span class="fp-figure">{group.completedCount}/{group.units.length}</span>
							<span class="fp-leg-group-chevron" aria-hidden="true">
								<Icon name="chevron-right" size={15} />
							</span>
						</span>
					</summary>
					<div class="fp-leg-group-body">
						{@render unitList(group.units, viewedAllLocked || groupLocked)}
					</div>
				</details>
			{/each}
		</div>
	{/if}
</div>

<style>
	.fp-voyage-leg {
		container-type: inline-size;
		margin-top: 16px;
		padding: 16px;
		background: var(--fp-paper);
		border: 1px solid var(--fp-border);
		border-radius: var(--fp-r-xl);
		box-shadow: var(--fp-shadow-card);
	}
	.fp-voyage-leg-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		margin-bottom: 12px;
	}
	.fp-voyage-leg-label {
		font-family: var(--fp-font-display);
		font-weight: 500;
		font-size: 1.125rem;
		color: var(--fp-ink);
		margin: 0;
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.fp-beta-badge {
		display: inline-block;
		margin-left: 4px;
		padding: 1px 6px;
		font-family: var(--fp-font-mono);
		font-size: 0.625rem;
		font-weight: 500;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		line-height: 1.4;
		vertical-align: middle;
		color: var(--fp-muted);
		border: 1px solid color-mix(in srgb, var(--fp-ink) 25%, transparent);
		border-radius: 999px;
	}
	.fp-leg-groups {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.fp-leg-group {
		border: 1px solid var(--fp-border);
		border-radius: var(--fp-r-md);
		background: var(--fp-cream);
		overflow: hidden;
	}
	.fp-leg-group-summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		min-height: 44px;
		padding: 8px 12px;
		cursor: pointer;
		list-style: none;
		touch-action: manipulation;
	}
	.fp-leg-group-summary::-webkit-details-marker {
		display: none;
	}
	.fp-leg-group-summary:focus-visible {
		outline: 2px solid var(--fp-ink);
		outline-offset: -2px;
	}
	.fp-leg-group-heading {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.fp-leg-group-title {
		font-size: 0.8125rem;
		font-weight: 600;
		color: var(--fp-ink);
	}
	.fp-leg-group-reason {
		font-size: 0.75rem;
		color: var(--fp-muted);
	}
	.fp-leg-group-meta {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		flex-shrink: 0;
		font-size: 0.75rem;
		color: var(--fp-muted);
	}
	.fp-leg-group-chevron {
		display: inline-flex;
		transition: transform 0.15s var(--fp-ease-out);
	}
	.fp-leg-group[open] .fp-leg-group-chevron {
		transform: rotate(90deg);
	}
	:global(html.reduce-motion) .fp-leg-group-chevron {
		transition: none;
	}
	.fp-leg-group-body {
		padding: 0 10px 10px;
	}
	.fp-voyage-leg :global(.fp-leg-glyph) {
		width: 22px;
		height: 22px;
		fill: none;
		stroke: var(--fp-jaipur);
		stroke-width: 1.6;
		stroke-linecap: round;
		stroke-linejoin: round;
		flex-shrink: 0;
	}
	.fp-lesson-nodes {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 8px;
	}
	@container (min-width: 32rem) {
		.fp-lesson-nodes {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	@container (min-width: 52rem) {
		.fp-lesson-nodes {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}
	.fp-lesson-node {
		position: relative;
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 48px;
		padding: 11px 13px;
		border: 1px solid var(--fp-border);
		border-radius: var(--fp-r-md);
		background: var(--fp-paper);
		color: inherit;
		text-decoration: none;
		box-shadow: var(--fp-elevation-1);
		touch-action: manipulation;
		transition:
			transform 0.14s var(--fp-ease-out),
			box-shadow 0.14s ease,
			border-color 0.14s ease;
	}
	@media (hover: hover) and (pointer: fine) {
		.fp-lesson-node:hover {
			transform: translateY(-2px);
			box-shadow: var(--fp-elevation-2);
			border-color: color-mix(in srgb, var(--fp-ink) 30%, var(--fp-paper));
		}
		:global(html.reduce-motion) .fp-lesson-node:hover {
			transform: none;
		}
	}
	.fp-lesson-node:focus-visible {
		outline: 2px solid var(--fp-ink);
		outline-offset: 2px;
	}
	.fp-lesson-node-icon {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 30px;
		height: 30px;
		flex-shrink: 0;
		border: 1px solid var(--fp-border);
		border-radius: 50%;
		font-size: 14px;
		font-weight: 700;
		color: var(--fp-muted);
		background: var(--fp-cream);
	}
	.fp-lesson-node-text {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.fp-lesson-node-title {
		font-size: 0.875rem;
		font-weight: 600;
		line-height: 1.2;
		color: var(--fp-ink);
		overflow-wrap: break-word;
	}
	.fp-lesson-node-reason {
		font-size: 0.75rem;
		line-height: 1.2;
		color: var(--fp-muted);
	}
	.fp-lesson-node--done {
		background: color-mix(in srgb, var(--fp-sage) 15%, var(--fp-paper));
		border-color: color-mix(in srgb, var(--fp-sage) 45%, var(--fp-border));
	}
	.fp-lesson-node--done .fp-lesson-node-icon {
		background: var(--fp-sage-text);
		border-color: var(--fp-sage-text);
		color: var(--fp-paper);
	}
	.fp-lesson-node--current {
		border-color: var(--fp-jaipur);
		box-shadow:
			var(--fp-elevation-1),
			0 0 0 2px color-mix(in srgb, var(--fp-jaipur) 30%, transparent);
	}
	.fp-lesson-node--current .fp-lesson-node-icon {
		background: var(--fp-saffron-text);
		border-color: var(--fp-saffron-text);
		color: var(--fp-paper);
	}
	.fp-lesson-node--locked {
		border-style: dashed;
		box-shadow: none;
		pointer-events: none;
		cursor: not-allowed;
	}
	.fp-lesson-node--locked .fp-lesson-node-title {
		color: var(--fp-muted);
		font-weight: 500;
	}
	.fp-lesson-node--locked .fp-lesson-node-icon {
		opacity: 0.6;
	}
</style>
