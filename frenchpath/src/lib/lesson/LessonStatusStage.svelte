<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '$lib/components/Icon.svelte';
	import InfoBanner from '$lib/components/InfoBanner.svelte';
	import * as m from '$lib/paraglide/messages';

	let {
		status,
		lockReason,
		onRetry
	}: {
		status: 'loading' | 'error' | 'locked';
		lockReason: string | null;
		onRetry: () => void;
	} = $props();
</script>

{#if status === 'loading'}
	<div class="mt-5 space-y-6" aria-busy="true">
		<h1 class="sr-only">{m.lesson_loading()}</h1>
		<p class="sr-only" role="status">{m.lesson_loading()}</p>
		<div class="fp-skeleton h-8 w-44"></div>
		<div class="fp-skeleton mt-6 h-40 w-full"></div>
		<div class="fp-skeleton mt-4 h-24 w-full"></div>
	</div>
{:else if status === 'error'}
	<h1 class="fp-display-md text-foreground">{m.lesson_load_error_title()}</h1>
	<InfoBanner variant="error" role="alert" class="mt-3">
		<p class="text-sm">{m.lesson_load_error_body()}</p>
		<div class="mt-3 flex flex-wrap gap-2">
			<button
				type="button"
				class="btn-primary min-h-11 text-sm"
				data-testid="lesson-load-retry"
				onclick={onRetry}
			>
				{m.common_retry()}
			</button>
			<a class="btn-secondary inline-flex min-h-11 items-center text-sm" href={resolve('/')}>
				{m.error_home()}
			</a>
		</div>
	</InfoBanner>
{:else}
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
{/if}
