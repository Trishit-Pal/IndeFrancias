<script lang="ts">
	import * as m from '$lib/paraglide/messages';
	import type { CelebrationRequest } from './orchestrator';
	import { clipForEvent, shouldUseFullCelebration } from './orchestrator';
	import CelebrationScene from './CelebrationScene.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Modal from '$lib/components/Modal.svelte';

	let {
		request,
		celebrationLevel = 'full',
		reduceMotion = false,
		onDismiss
	}: {
		request: CelebrationRequest | null;
		celebrationLevel?: 'full' | 'minimal';
		reduceMotion?: boolean;
		onDismiss: () => void;
	} = $props();

	const useScene = $derived(request && shouldUseFullCelebration(celebrationLevel, reduceMotion));
</script>

<Modal
	open={Boolean(request)}
	labelledby="celebration-title"
	testid="celebration-overlay"
	onClose={onDismiss}
>
	{#if request}
		<div class="text-center">
			{#if useScene}
				<CelebrationScene clip={clipForEvent(request.event)} />
			{:else}
				<span class="fp-medallion fp-confetti-lite" aria-hidden="true">
					<Icon name="spark" size={34} />
				</span>
			{/if}
			<h2 id="celebration-title" class="mt-4 text-xl font-bold text-balance text-foreground">
				{request.title}
			</h2>
			{#if request.subtitle}
				<p class="mt-2 text-sm text-muted">{request.subtitle}</p>
			{/if}
			<button
				type="button"
				class="btn-primary mt-6 w-full"
				onclick={onDismiss}
				data-testid="celebration-skip"
			>
				{m.lesson_continue()}
			</button>
		</div>
	{/if}
</Modal>
