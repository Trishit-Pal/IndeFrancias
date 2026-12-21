<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { settingsRepo, srsRepo } from '$lib/db';
	import type { CefrLevel, NativeLanguage, SrsCard } from '$lib/db/schema';
	import {
		filterLexiconEntries,
		loadAllSyllabusLexicon,
		loadLearnedLexicon,
		type LexiconEntry
	} from '$lib/content/lexiconIndex';
	import LexiconCard from '$lib/content/LexiconCard.svelte';
	import { speakFrench, stopSpeaking, ttsAvailable } from '$lib/audio/tts';
	import { logDevError } from '$lib/platform/logger';
	import InfoBanner from '$lib/components/InfoBanner.svelte';
	import * as m from '$lib/paraglide/messages';

	type Scope = 'learned' | 'all';

	const CEFR_FILTERS: readonly (CefrLevel | 'ALL')[] = ['ALL', 'A1', 'A2', 'B1', 'B2', 'C1'];
	const RENDER_BATCH = 80;

	let scope = $state<Scope>('learned');
	let cefrLevel = $state<CefrLevel | 'ALL'>('ALL');
	let query = $state('');
	let loading = $state(true);
	let loadingAll = $state(false);
	let loadError = $state(false);
	let nativeLanguage = $state<NativeLanguage>('hi');
	let srsCards = $state<SrsCard[]>([]);
	let learnedEntries = $state<LexiconEntry[]>([]);
	let allEntries = $state<LexiconEntry[] | null>(null);
	let visibleLimit = $state(RENDER_BATCH);
	let speakingId = $state<string | null>(null);

	const canSpeak = ttsAvailable();
	const activeSource = $derived(scope === 'all' ? (allEntries ?? []) : learnedEntries);
	const filtered = $derived(filterLexiconEntries(activeSource, { query, cefrLevel }));
	const visibleEntries = $derived(filtered.slice(0, visibleLimit));

	$effect(() => {
		void query;
		void cefrLevel;
		void scope;
		visibleLimit = RENDER_BATCH;
	});

	$effect(() => () => stopSpeaking());

	onMount(async () => {
		try {
			const [settings, cards] = await Promise.all([
				settingsRepo.getSettings(),
				srsRepo.getAllCards()
			]);
			nativeLanguage = settings.nativeLanguage;
			srsCards = cards;
			learnedEntries = await loadLearnedLexicon(cards, nativeLanguage);
		} catch (error) {
			logDevError('lexicon', 'learned load failed', error);
			loadError = true;
		} finally {
			loading = false;
		}
	});

	async function selectScope(next: Scope) {
		scope = next;
		if (next === 'all' && allEntries === null && !loadingAll) {
			loadingAll = true;
			loadError = false;
			try {
				allEntries = await loadAllSyllabusLexicon(srsCards, nativeLanguage);
			} catch (error) {
				logDevError('lexicon', 'all syllabus load failed', error);
				loadError = true;
			} finally {
				loadingAll = false;
			}
		}
	}

	function playWord(entry: LexiconEntry) {
		if (!canSpeak) return;
		speakingId = entry.id;
		speakFrench(entry.french, {
			onEnd: () => {
				if (speakingId === entry.id) speakingId = null;
			}
		});
	}
</script>

<svelte:head><title>{m.lexicon_title()} · FrenchPath</title></svelte:head>

<main class="page-shell" data-testid="lexicon-page">
	<header class="flex flex-wrap items-end justify-between gap-3">
		<div>
			<p class="fp-eyebrow text-primary" lang="fr">Lexique</p>
			<h1 class="fp-display-lg text-balance text-foreground">{m.lexicon_title()}</h1>
			<p class="mt-0.5 text-sm text-muted">{m.lexicon_subtitle()}</p>
		</div>
		<a href={resolve('/progress')} class="btn-secondary text-sm">
			{m.nav_progress()}
		</a>
	</header>

	{#if loadError}
		<InfoBanner variant="error" role="alert" class="mt-4">
			<p>{m.home_load_error()}</p>
			<button
				type="button"
				class="btn-secondary mt-3 text-sm"
				onclick={() => (scope === 'all' ? void selectScope('all') : location.reload())}
			>
				{m.common_retry()}
			</button>
		</InfoBanner>
	{/if}

	<section class="surface-card mt-5 space-y-4 p-4" aria-label={m.lexicon_search_label()}>
		<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
			<div class="inline-flex rounded-[12px] border border-border bg-subtle p-1" role="tablist">
				<button
					type="button"
					role="tab"
					aria-selected={scope === 'learned'}
					class="min-h-11 rounded-[9px] px-3.5 text-sm font-semibold transition {scope === 'learned'
						? 'bg-card text-foreground shadow-xs'
						: 'text-muted hover:text-foreground'}"
					onclick={() => void selectScope('learned')}
					data-testid="lexicon-tab-learned"
				>
					{m.lexicon_tab_learned({ count: String(learnedEntries.length) })}
				</button>
				<button
					type="button"
					role="tab"
					aria-selected={scope === 'all'}
					class="min-h-11 rounded-[9px] px-3.5 text-sm font-semibold transition {scope === 'all'
						? 'bg-card text-foreground shadow-xs'
						: 'text-muted hover:text-foreground'}"
					onclick={() => void selectScope('all')}
					data-testid="lexicon-tab-all"
				>
					{m.lexicon_tab_all()}
				</button>
			</div>

			<div class="relative flex-1 sm:max-w-sm">
				<label for="lexicon-search" class="sr-only">{m.lexicon_search_label()}</label>
				<input
					id="lexicon-search"
					type="search"
					class="field-input w-full"
					placeholder={m.lexicon_search_placeholder()}
					bind:value={query}
					data-testid="lexicon-search"
				/>
			</div>
		</div>

		<div class="flex flex-wrap items-center justify-between gap-2">
			<div class="flex flex-wrap gap-1.5" role="group" aria-label={m.lexicon_filter_cefr()}>
				{#each CEFR_FILTERS as lvl (lvl)}
					<button
						type="button"
						class="min-h-11 rounded-full border px-3.5 text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)] {cefrLevel ===
						lvl
							? 'border-primary bg-primary text-[var(--fp-on-primary)]'
							: 'border-border bg-card text-muted hover:text-foreground'}"
						aria-pressed={cefrLevel === lvl}
						onclick={() => (cefrLevel = lvl)}
						data-testid="lexicon-filter-{lvl.toLowerCase()}"
					>
						{lvl === 'ALL' ? m.lexicon_filter_all() : lvl}
					</button>
				{/each}
			</div>

			<p class="fp-figure text-xs text-muted" data-testid="lexicon-count">
				{m.lexicon_result_count({ count: String(filtered.length) })}
			</p>
		</div>
	</section>

	{#if loading || loadingAll}
		<div class="mt-5 grid gap-3 sm:grid-cols-2" aria-busy="true">
			<div class="fp-skeleton h-28 w-full"></div>
			<div class="fp-skeleton h-28 w-full"></div>
			<div class="fp-skeleton h-28 w-full"></div>
			<div class="fp-skeleton h-28 w-full"></div>
		</div>
	{:else if scope === 'learned' && learnedEntries.length === 0}
		<section class="surface-card mt-5 p-6 text-center" data-testid="lexicon-empty-learned">
			<p class="fp-serif text-lg font-semibold text-foreground">
				{m.lexicon_empty_learned_title()}
			</p>
			<p class="mt-1.5 text-sm text-muted">{m.lexicon_empty_learned_desc()}</p>
			<div class="mt-4 flex flex-wrap justify-center gap-2">
				<button
					type="button"
					class="btn-primary text-sm"
					onclick={() => void selectScope('all')}
					data-testid="lexicon-browse-all-cta"
				>
					{m.lexicon_browse_all_cta()}
				</button>
				<a href={resolve('/')} class="btn-secondary text-sm">
					{m.nav_learn()}
				</a>
			</div>
		</section>
	{:else if filtered.length === 0}
		<section class="surface-card mt-5 p-6 text-center" data-testid="lexicon-empty-search">
			<p class="text-sm text-muted">{m.lexicon_no_matches()}</p>
		</section>
	{:else}
		<ul class="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2" data-testid="lexicon-list">
			{#each visibleEntries as entry (entry.id)}
				<LexiconCard {entry} {canSpeak} speaking={speakingId === entry.id} onPlay={playWord} />
			{/each}
		</ul>

		{#if filtered.length > visibleLimit}
			<div class="mt-5 text-center">
				<button
					type="button"
					class="btn-secondary text-sm"
					onclick={() => (visibleLimit += RENDER_BATCH)}
				>
					{m.lexicon_show_more({ remaining: String(filtered.length - visibleLimit) })}
				</button>
			</div>
		{/if}
	{/if}
</main>
