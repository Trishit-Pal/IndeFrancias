<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { getSettings } from '$lib/db/repositories/settings';
	import { getAllCards } from '$lib/db/repositories/srs';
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
	const VALID_LEVELS = new Set<string>(CEFR_FILTERS);
	const RENDER_BATCH = 80;

	let scope = $state<Scope>('learned');
	let cefrLevel = $state<CefrLevel | 'ALL'>('ALL');
	let query = $state('');
	let loading = $state(true);
	let loadingAll = $state(false);
	let loadError = $state(false);
	let hydrated = $state(false);
	let nativeLanguage = $state<NativeLanguage>('hi');
	let srsCards = $state<SrsCard[]>([]);
	let learnedEntries = $state<LexiconEntry[]>([]);
	let allEntries = $state<LexiconEntry[] | null>(null);
	let visibleLimit = $state(RENDER_BATCH);
	let speakingId = $state<string | null>(null);

	let searchInput = $state<HTMLInputElement>();
	let tabLearnedEl = $state<HTMLButtonElement>();
	let tabAllEl = $state<HTMLButtonElement>();
	let panelEl = $state<HTMLElement>();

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

	// If a Day-1 learner types a search query while on an empty "My words" tab, switch straight to All syllabus.
	$effect(() => {
		if (hydrated && scope === 'learned' && learnedEntries.length === 0 && query.trim().length > 0) {
			void selectScope('all');
		}
	});

	// Keep filter state in the URL so Back/Forward and reloads restore the learner's view.
	$effect(() => {
		if (!hydrated) return;
		const parts: string[] = [];
		if (scope === 'all') parts.push('scope=all');
		if (cefrLevel !== 'ALL') parts.push(`level=${encodeURIComponent(cefrLevel)}`);
		const trimmed = query.trim();
		if (trimmed) parts.push(`q=${encodeURIComponent(trimmed)}`);
		const qs = parts.join('&');
		const target = qs ? `${resolve('/lexicon')}?${qs}` : resolve('/lexicon');
		const current = `${page.url.pathname}${page.url.search}`;
		if (target !== current) {
			try {
				// eslint-disable-next-line svelte/no-navigation-without-resolve -- base path comes from resolve('/lexicon')
				replaceState(target, page.state);
			} catch {
				// Ignore history sync errors in non-browser test harnesses.
			}
		}
	});

	$effect(() => () => stopSpeaking());

	async function loadInitial(initialScope: Scope) {
		loading = true;
		loadError = false;
		try {
			const [settings, cards] = await Promise.all([getSettings(), getAllCards()]);
			nativeLanguage = settings.nativeLanguage;
			srsCards = cards;
			learnedEntries = await loadLearnedLexicon(cards, nativeLanguage);
			if (initialScope === 'all') {
				loadingAll = true;
				try {
					allEntries = await loadAllSyllabusLexicon(cards, nativeLanguage);
				} finally {
					loadingAll = false;
				}
			}
		} catch (error) {
			logDevError('lexicon', 'initial load failed', error);
			loadError = true;
		} finally {
			loading = false;
			hydrated = true;
		}
	}

	onMount(() => {
		const params = page.url.searchParams;
		const paramScope = params.get('scope');
		const paramLevel = params.get('level')?.toUpperCase();
		const paramQuery = params.get('q') ?? '';
		if (paramScope === 'all') scope = 'all';
		if (paramLevel && VALID_LEVELS.has(paramLevel)) {
			cefrLevel = paramLevel as CefrLevel | 'ALL';
		}
		if (paramQuery) query = paramQuery;
		void loadInitial(scope);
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

	function onTabKeydown(event: KeyboardEvent) {
		let next: Scope | null = null;
		if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
			next = scope === 'learned' ? 'all' : 'learned';
		} else if (event.key === 'Home') {
			next = 'learned';
		} else if (event.key === 'End') {
			next = 'all';
		}
		if (!next) return;
		event.preventDefault();
		void selectScope(next);
		if (next === 'learned') tabLearnedEl?.focus();
		else tabAllEl?.focus();
	}

	function onWindowKeydown(event: KeyboardEvent) {
		if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
		const target = event.target as HTMLElement | null;
		if (
			target &&
			(target.tagName === 'INPUT' ||
				target.tagName === 'TEXTAREA' ||
				target.tagName === 'SELECT' ||
				target.isContentEditable)
		) {
			return;
		}
		event.preventDefault();
		searchInput?.focus();
	}

	function resetFilters() {
		query = '';
		cefrLevel = 'ALL';
		searchInput?.focus();
	}

	async function showMoreEntries() {
		const prevCount = visibleLimit;
		visibleLimit += RENDER_BATCH;
		if (visibleLimit >= filtered.length) {
			await tick();
			const newlyRevealed = panelEl?.querySelectorAll<HTMLElement>('[data-testid="lexicon-entry"]');
			const target = newlyRevealed?.[prevCount] ?? panelEl;
			target?.setAttribute('tabindex', '-1');
			target?.focus();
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

<svelte:window onkeydown={onWindowKeydown} />
<svelte:head><title>{m.lexicon_title()} · FrenchPath</title></svelte:head>

<main class="page-shell" data-testid="lexicon-page">
	<header class="flex flex-wrap items-end justify-between gap-3">
		<div>
			<h1 class="fp-display-lg text-balance text-foreground">{m.lexicon_title()}</h1>
			<p class="mt-1 text-sm text-muted">{m.lexicon_subtitle()}</p>
		</div>
		<a href={resolve('/practice')} class="btn-secondary text-sm">
			{m.nav_practice()}
		</a>
	</header>

	{#if loadError}
		<InfoBanner variant="error" role="alert" class="mt-4">
			<p>{m.lexicon_load_error()}</p>
			<button
				type="button"
				class="btn-secondary mt-3 text-sm"
				onclick={() => (scope === 'all' ? void selectScope('all') : void loadInitial(scope))}
			>
				{m.common_retry()}
			</button>
		</InfoBanner>
	{/if}

	<section
		class="fp-lexicon-toolbar mt-5 space-y-4 border-b border-border pb-4"
		aria-label={m.lexicon_search_label()}
	>
		<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
			<div
				class="inline-flex rounded-[12px] border border-border bg-subtle p-1"
				role="tablist"
				aria-label={m.lexicon_scope_label()}
			>
				<button
					bind:this={tabLearnedEl}
					id="lexicon-tab-learned"
					type="button"
					role="tab"
					aria-selected={scope === 'learned'}
					aria-controls="lexicon-panel"
					tabindex={scope === 'learned' ? 0 : -1}
					class="min-h-11 rounded-[9px] px-3.5 text-sm font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)] {scope ===
					'learned'
						? 'bg-card text-foreground'
						: 'text-muted hover:text-foreground'}"
					onclick={() => void selectScope('learned')}
					onkeydown={onTabKeydown}
					data-testid="lexicon-tab-learned"
				>
					<span class="fp-figure">
						{m.lexicon_tab_learned({ count: String(learnedEntries.length) })}
					</span>
				</button>
				<button
					bind:this={tabAllEl}
					id="lexicon-tab-all"
					type="button"
					role="tab"
					aria-selected={scope === 'all'}
					aria-controls="lexicon-panel"
					tabindex={scope === 'all' ? 0 : -1}
					class="min-h-11 rounded-[9px] px-3.5 text-sm font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)] {scope ===
					'all'
						? 'bg-card text-foreground'
						: 'text-muted hover:text-foreground'}"
					onclick={() => void selectScope('all')}
					onkeydown={onTabKeydown}
					data-testid="lexicon-tab-all"
				>
					{m.lexicon_tab_all()}
				</button>
			</div>

			<div class="relative flex-1 sm:max-w-sm">
				<label for="lexicon-search" class="sr-only">{m.lexicon_search_label()}</label>
				<input
					bind:this={searchInput}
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
			<div class="flex flex-wrap gap-2" role="group" aria-label={m.lexicon_filter_cefr()}>
				{#each CEFR_FILTERS as lvl (lvl)}
					<button
						type="button"
						class="min-h-11 rounded-full border px-3.5 text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)] {cefrLevel ===
						lvl
							? 'border-primary bg-primary text-primary-foreground'
							: 'border-border bg-card text-muted hover:text-foreground'}"
						aria-pressed={cefrLevel === lvl}
						onclick={() => (cefrLevel = lvl)}
						data-testid="lexicon-filter-{lvl.toLowerCase()}"
					>
						{lvl === 'ALL' ? m.lexicon_filter_all() : lvl}
					</button>
				{/each}
			</div>

			<p
				class="fp-figure text-xs text-muted"
				aria-live="polite"
				aria-atomic="true"
				data-testid="lexicon-count"
			>
				{m.lexicon_result_count({ count: String(filtered.length) })}
			</p>
		</div>
	</section>

	<div
		bind:this={panelEl}
		id="lexicon-panel"
		role="tabpanel"
		aria-labelledby={scope === 'all' ? 'lexicon-tab-all' : 'lexicon-tab-learned'}
		class="outline-none"
	>
		{#if loading || loadingAll}
			<div class="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true">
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
			<section
				class="surface-card mt-5 space-y-3 p-6 text-center"
				data-testid="lexicon-empty-search"
			>
				<p class="text-sm text-muted">{m.lexicon_no_matches()}</p>
				<button
					type="button"
					class="btn-secondary text-sm"
					onclick={resetFilters}
					data-testid="lexicon-reset-filters"
				>
					{m.lexicon_reset_filters()}
				</button>
			</section>
		{:else}
			<ul
				class="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3"
				data-testid="lexicon-list"
			>
				{#each visibleEntries as entry (entry.id)}
					<LexiconCard {entry} {canSpeak} speaking={speakingId === entry.id} onPlay={playWord} />
				{/each}
			</ul>

			{#if filtered.length > visibleLimit}
				<div class="mt-5 text-center">
					<button
						type="button"
						class="btn-secondary fp-figure text-sm"
						onclick={() => void showMoreEntries()}
					>
						{m.lexicon_show_more({ remaining: String(filtered.length - visibleLimit) })}
					</button>
				</div>
			{/if}
		{/if}
	</div>
</main>

<style>
	@media (min-width: 1024px) and (min-height: 720px) {
		.fp-lexicon-toolbar {
			position: sticky;
			top: var(--fp-header-h);
			z-index: 10;
			background: var(--fp-canvas);
			padding-top: 0.75rem;
		}
	}
</style>
