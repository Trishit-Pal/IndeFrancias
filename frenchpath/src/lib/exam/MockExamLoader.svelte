<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import * as m from '$lib/paraglide/messages';
	import type { MockExam } from '$lib/exam/types';
	import type MockExamRunnerComponent from '$lib/exam/MockExamRunner.svelte';
	import InfoBanner from '$lib/components/InfoBanner.svelte';

	let {
		exam,
		assessmentId,
		assessmentSlug
	}: {
		exam: MockExam;
		assessmentId: string;
		assessmentSlug: string;
	} = $props();

	let MockExamRunner = $state<typeof MockExamRunnerComponent | null>(null);
	let loadFailed = $state(false);
	let destroyed = false;

	async function loadRunner() {
		loadFailed = false;
		try {
			const mod = await import('$lib/exam/MockExamRunner.svelte');
			if (!destroyed) MockExamRunner = mod.default;
		} catch {
			if (!destroyed) loadFailed = true;
		}
	}

	onMount(() => {
		void loadRunner();
		return () => {
			destroyed = true;
		};
	});
</script>

{#if MockExamRunner}
	<MockExamRunner {exam} {assessmentId} {assessmentSlug} />
{:else if loadFailed}
	<main class="page-shell">
		<h1 class="fp-display-md text-foreground">{exam.title}</h1>
		<InfoBanner variant="error" role="alert" class="mt-4">
			<p>{m.home_load_error()}</p>
			<div class="mt-3 flex flex-wrap gap-2">
				<button type="button" class="btn-secondary text-sm" onclick={() => void loadRunner()}>
					{m.common_retry()}
				</button>
				<a class="btn-secondary text-sm" href={resolve('/')}>{m.common_back_to_path()}</a>
			</div>
		</InfoBanner>
	</main>
{:else}
	<main class="page-shell" aria-busy="true">
		<h1 class="sr-only">{exam.title}</h1>
		<p class="sr-only" role="status">{m.common_loading()}</p>
		<div class="fp-skeleton h-8 w-56"></div>
		<div class="fp-skeleton mt-4 h-44 w-full"></div>
	</main>
{/if}
