<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import * as m from '$lib/paraglide/messages';
	import type { CityGlyph, PassportStamp, StampId } from './stamps';

	let { stamps }: { stamps: readonly PassportStamp[] } = $props();

	const earnedCount = $derived(stamps.filter((s) => s.earned).length);

	function stampTitle(id: StampId): string {
		switch (id) {
			case 'first_step':
				return m.stamp_first_title();
			case 'perfect_lesson':
				return m.stamp_perfect_title();
			case 'streak_7':
				return m.stamp_streak_title({ days: '7' });
			case 'streak_30':
				return m.stamp_streak_title({ days: '30' });
			case 'streak_100':
				return m.stamp_streak_title({ days: '100' });
			case 'city_marseille':
				return 'Marseille · A1';
			case 'city_lyon':
				return 'Lyon · A2';
			case 'city_bordeaux':
				return 'Bordeaux · B1';
			case 'city_strasbourg':
				return 'Strasbourg · B2';
			case 'city_paris':
				return 'Paris · C1';
			case 'checkpoints_4':
				return m.stamp_checkpoints_title();
			case 'delf_a2':
				return 'DELF A2';
			case 'delf_b1':
				return 'DELF B1';
			case 'delf_b2':
				return 'DELF B2';
			case 'dalf_c1':
				return 'DALF C1';
			case 'vocab_100':
				return m.stamp_vocab_title({ count: '100' });
			case 'vocab_500':
				return m.stamp_vocab_title({ count: '500' });
			case 'coco_5':
				return m.home_coco_level({ level: '5' });
			case 'coco_10':
				return m.home_coco_level({ level: '10' });
		}
	}

	function stampRequirement(id: StampId): string {
		switch (id) {
			case 'first_step':
				return m.stamp_first_req();
			case 'perfect_lesson':
				return m.stamp_perfect_req();
			case 'streak_7':
				return m.stamp_streak_req({ days: '7' });
			case 'streak_30':
				return m.stamp_streak_req({ days: '30' });
			case 'streak_100':
				return m.stamp_streak_req({ days: '100' });
			case 'city_marseille':
				return m.stamp_city_req({ level: 'A1' });
			case 'city_lyon':
				return m.stamp_city_req({ level: 'A2' });
			case 'city_bordeaux':
				return m.stamp_city_req({ level: 'B1' });
			case 'city_strasbourg':
				return m.stamp_city_req({ level: 'B2' });
			case 'city_paris':
				return m.stamp_city_req({ level: 'C1' });
			case 'checkpoints_4':
				return m.stamp_checkpoints_req({ count: '4' });
			case 'delf_a2':
				return m.stamp_exam_req({ exam: 'DELF A2' });
			case 'delf_b1':
				return m.stamp_exam_req({ exam: 'DELF B1' });
			case 'delf_b2':
				return m.stamp_exam_req({ exam: 'DELF B2' });
			case 'dalf_c1':
				return m.stamp_exam_req({ exam: 'DALF C1' });
			case 'vocab_100':
				return m.stamp_vocab_req({ count: '100' });
			case 'vocab_500':
				return m.stamp_vocab_req({ count: '500' });
			case 'coco_5':
				return m.stamp_coco_req({ level: '5' });
			case 'coco_10':
				return m.stamp_coco_req({ level: '10' });
		}
	}
</script>

{#snippet cityLandmark(key: CityGlyph)}
	<svg class="fp-stamp-svg" viewBox="0 0 24 24" aria-hidden="true">
		{#if key === 'marseille'}
			<path d="M4.5 16.5 H19.5 L17.5 20 H6.5 Z" />
			<path d="M12 4 V16.5" />
			<path d="M12 5 L18 15 H12 Z" />
		{:else if key === 'lyon'}
			<path d="M5 15.5 A7 7 0 0 1 19 15.5" />
			<path d="M3.5 15.5 H20.5" />
			<path d="M12 6 V8" />
			<circle cx="12" cy="5.2" r="1.1" />
		{:else if key === 'bordeaux'}
			<path d="M12 3.5 V6.4" />
			<path d="M12 5 Q15 4.2 15.6 6.6" />
			<circle cx="10" cy="9" r="1.9" />
			<circle cx="14" cy="9" r="1.9" />
			<circle cx="12" cy="12" r="1.9" />
			<circle cx="8.6" cy="12.6" r="1.9" />
			<circle cx="15.4" cy="12.6" r="1.9" />
			<circle cx="12" cy="15.4" r="1.9" />
		{:else if key === 'strasbourg'}
			<path d="M12 3.2 L8 20 H16 Z" />
			<path d="M12 1 V3.2 M10.7 1.9 H13.3" />
			<path d="M11 20 V16.4 A1 1 0 0 1 13 16.4 V20" />
			<circle cx="12" cy="13" r="1.2" />
		{:else if key === 'paris'}
			<path d="M6.5 20 C9 13 11 8 12 3 C13 8 15 13 17.5 20" />
			<path d="M8.7 13 H15.3" />
			<path d="M7.3 17 H16.7" />
			<path d="M6.5 20 H17.5" />
		{/if}
	</svg>
{/snippet}

<section class="surface-card p-4" data-testid="passport-stamps" aria-labelledby="stamps-heading">
	<div class="flex flex-wrap items-baseline justify-between gap-2">
		<div>
			<h2 id="stamps-heading" class="fp-serif text-lg text-balance text-foreground">
				{m.stamps_title()}
			</h2>
			<p class="text-xs text-muted">{m.stamps_subtitle()}</p>
		</div>
		<p class="fp-figure text-xs font-semibold text-muted" data-testid="stamps-summary">
			{m.stamps_count({ earned: String(earnedCount), total: String(stamps.length) })}
		</p>
	</div>

	<ul class="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
		{#each stamps as stamp (stamp.id)}
			<li
				class="fp-stamp"
				class:fp-stamp--earned={stamp.earned}
				style="--stamp-tint: {stamp.tint}"
				data-testid="passport-stamp"
				data-stamp-id={stamp.id}
				data-earned={stamp.earned ? 'true' : 'false'}
			>
				<span class="fp-stamp-seal" aria-hidden="true">
					{#if stamp.cityGlyph}
						{@render cityLandmark(stamp.cityGlyph)}
					{:else if stamp.icon}
						<Icon name={stamp.icon} size={22} />
					{/if}
				</span>
				<span class="fp-stamp-title">{stampTitle(stamp.id)}</span>
				<span class="fp-stamp-req">{stampRequirement(stamp.id)}</span>
				<span class="fp-stamp-state">
					{stamp.earned ? m.stamp_earned() : m.stamp_locked()}
				</span>
			</li>
		{/each}
	</ul>
</section>

<style>
	.fp-stamp {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		padding: 12px 10px;
		border: 1px dashed var(--fp-border);
		border-radius: var(--fp-r-md);
		background: var(--fp-cream);
		text-align: center;
	}
	.fp-stamp--earned {
		border-style: solid;
		border-color: color-mix(in srgb, var(--stamp-tint) 55%, var(--fp-border));
		background: color-mix(in srgb, var(--stamp-tint) 12%, var(--fp-paper));
	}
	.fp-stamp-seal {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		height: 44px;
		border-radius: 50%;
		border: 1px dashed var(--fp-border);
		background: var(--fp-paper);
		color: var(--fp-muted);
	}
	.fp-stamp--earned .fp-stamp-seal {
		border-style: solid;
		border-color: var(--stamp-tint);
		color: color-mix(in srgb, var(--stamp-tint) 75%, var(--fp-ink));
	}
	.fp-stamp-svg {
		width: 22px;
		height: 22px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.75;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.fp-stamp-title {
		margin-top: 2px;
		font-size: 13px;
		font-weight: 600;
		line-height: 1.2;
		color: var(--fp-muted);
	}
	.fp-stamp--earned .fp-stamp-title {
		color: var(--fp-ink);
	}
	.fp-stamp-req {
		font-size: 11px;
		line-height: 1.3;
		color: var(--fp-muted);
	}
	.fp-stamp-state {
		margin-top: auto;
		padding-top: 2px;
		font-size: 12px;
		color: var(--fp-muted);
	}
	.fp-stamp--earned .fp-stamp-state {
		color: var(--fp-sage-text);
		font-weight: 600;
	}
</style>
