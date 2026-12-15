<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { skillProfileRepo } from '$lib/db';
	import type { SkillProfileRecord } from '$lib/db/schema';
	import { focusMode } from '$lib/gamification/todayPlan';
	import { ttsAvailable } from '$lib/audio/tts';
	import { formatSkillName } from '$lib/i18n/formatters';
	import * as m from '$lib/paraglide/messages';

	const LEVEL_ORDER = ['A1', 'A2', 'B1', 'B2', 'C1'] as const;

	let {
		initialProfiles
	}: {
		initialProfiles?: SkillProfileRecord[];
	} = $props();

	let loadedProfiles = $state<SkillProfileRecord[]>([]);
	const profiles = $derived(initialProfiles ?? loadedProfiles);

	const weakest = $derived(
		[...profiles]
			.sort((a, b) => LEVEL_ORDER.indexOf(a.estimatedLevel) - LEVEL_ORDER.indexOf(b.estimatedLevel))
			.slice(0, 2)
	);

	function reviewModeFor(skill: SkillProfileRecord['skill']): string {
		return focusMode(skill, { tts: ttsAvailable(), asr: false }).mode;
	}

	onMount(async () => {
		if (initialProfiles !== undefined) return;
		try {
			loadedProfiles = await skillProfileRepo.getAllSkillProfiles();
		} catch {
			loadedProfiles = [];
		}
	});
</script>

{#if weakest.length > 0}
	<section class="surface-card p-3" data-testid="weak-skill-chips">
		<p class="fp-eyebrow text-muted">{m.weak_skills_title()}</p>
		<div class="mt-2 flex flex-wrap gap-2">
			{#each weakest as profile (profile.skill)}
				<a
					href="{resolve('/review')}?mode={reviewModeFor(profile.skill)}"
					class="inline-flex min-h-11 items-center rounded-full border border-primary/40 bg-jaipur-light px-3 py-1.5 text-sm font-medium text-primary hover:border-primary"
					data-testid="weak-skill-{profile.skill}"
				>
					{formatSkillName(profile.skill)} · {profile.estimatedLevel}
				</a>
			{/each}
		</div>
	</section>
{/if}
