<script lang="ts">
	import ExamTimer from './ExamTimer.svelte';

	let {
		eyebrow,
		examName,
		examLevel,
		activeSection,
		totalSeconds,
		onExpire
	}: {
		eyebrow: string;
		examName: string;
		examLevel: string;
		activeSection: boolean;
		totalSeconds: number;
		onExpire: () => void;
	} = $props();
</script>

<header class="fp-exam-header mt-3" class:fp-exam-header--sticky={activeSection}>
	<div class="min-w-0 flex-1">
		<p class="fp-exam-eyebrow" lang="fr">{eyebrow}</p>
		<h1 class="fp-exam-title text-balance">
			<span translate="no">{examName} {examLevel}</span> — <span lang="fr">Épreuve blanche</span>
		</h1>
	</div>
	{#if activeSection}
		<ExamTimer {totalSeconds} {onExpire} />
	{:else}
		<div class="fp-exam-badge" translate="no">
			<span>{examLevel}</span>
			<small>CEFR</small>
		</div>
	{/if}
</header>

<style>
	.fp-exam-header--sticky {
		position: sticky;
		top: calc(var(--fp-header-h) + 0.5rem);
		z-index: 15;
	}
	@media (orientation: landscape) and (max-height: 500px) {
		.fp-exam-header--sticky {
			top: 0.35rem;
			padding: 8px 14px;
		}
		.fp-exam-header--sticky :global(.fp-exam-eyebrow) {
			display: none;
		}
	}
</style>
