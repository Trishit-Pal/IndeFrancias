<script lang="ts">
	import { onMount } from 'svelte';
	import { settingsRepo, type Settings, type UiLanguage } from '$lib/db';
	import { LANGUAGES } from '$lib/i18n/languages';
	import { isPersisted, migrateLegacyLastExport } from '$lib/pwa/persist';
	import { isNativePlatform } from '$lib/platform';
	import { applyTheme, isDarkTheme } from '$lib/theme/apply';
	import { syncNativeStatusBar } from '$lib/platform/shell';
	import { configureTts, listFrenchVoices, voicesReady } from '$lib/audio/tts';
	import pkg from '../../../package.json';
	import InfoBanner from '$lib/components/InfoBanner.svelte';
	import LearningPrefsSection from '$lib/settings/LearningPrefsSection.svelte';
	import AudioAppearanceSection from '$lib/settings/AudioAppearanceSection.svelte';
	import DataPortabilitySection from '$lib/settings/DataPortabilitySection.svelte';
	import UpdatesAndResetSection from '$lib/settings/UpdatesAndResetSection.svelte';
	import * as m from '$lib/paraglide/messages';
	import { getLocale } from '$lib/paraglide/runtime';

	let settings = $state<Settings | null>(null);
	let loadError = $state(false);
	let persisted = $state(false);
	let message = $state('');
	let frenchVoices = $state<{ uri: string; label: string }[]>([]);

	const currentLocale = getLocale() as UiLanguage;
	const localeTag = LANGUAGES[currentLocale].htmlLang;

	async function loadSettingsPage() {
		loadError = false;
		try {
			settings = await migrateLegacyLastExport(await settingsRepo.getSettings());
			persisted = await isPersisted();
			const voices = await voicesReady();
			frenchVoices = listFrenchVoices(voices).map((v) => ({
				uri: v.voiceURI,
				label: `${v.name} (${v.lang})`
			}));
		} catch {
			loadError = true;
		}
	}

	async function refreshSettings() {
		settings = await settingsRepo.getSettings();
	}

	onMount(() => {
		void loadSettingsPage();
	});

	async function update(patch: Partial<Settings>) {
		try {
			settings = await settingsRepo.saveSettings(patch);
			document.documentElement.classList.toggle('reduce-motion', settings.reduceMotion);
			if (patch.theme !== undefined) {
				applyTheme(settings.theme);
				if (isNativePlatform()) void syncNativeStatusBar(isDarkTheme(settings.theme));
			}
			if (patch.ttsVoice !== undefined || patch.audioSpeed !== undefined) {
				configureTts(settings.ttsVoice, settings.audioSpeed);
			}
		} catch {
			message = m.save_failed_banner();
		}
	}
</script>

<svelte:head><title>{m.settings_title()} · FrenchPath</title></svelte:head>

<main class="page-shell">
	<h1 class="fp-display-lg text-balance text-foreground">{m.settings_title()}</h1>

	{#if settings}
		<div class="fp-settings-layout mt-4">
			<div class="fp-jump-pills fp-settings-toc" role="group" aria-label={m.settings_title()}>
				<a class="fp-jump-pill" href="#learning">{m.settings_my_learning()}</a>
				<a class="fp-jump-pill" href="#appearance">{m.settings_section_appearance_audio()}</a>
				<a class="fp-jump-pill" href="#data">{m.settings_section_data_privacy()}</a>
				<a class="fp-jump-pill" href="#about">{m.settings_section_updates_about()}</a>
			</div>

			<div class="fp-settings-sections mt-5 space-y-6">
				<LearningPrefsSection
					{settings}
					onUpdate={update}
					onRefreshSettings={refreshSettings}
					onMessage={(text) => (message = text)}
				/>

				<AudioAppearanceSection
					{settings}
					{frenchVoices}
					onUpdate={update}
					onMessage={(text) => (message = text)}
				/>

				<DataPortabilitySection
					{settings}
					{persisted}
					{localeTag}
					onSettingsChanged={(next) => (settings = next)}
					onPersistedChanged={(next) => (persisted = next)}
					onMessage={(text) => (message = text)}
				/>

				<UpdatesAndResetSection
					{settings}
					version={pkg.version}
					onUpdate={update}
					onMessage={(text) => (message = text)}
				/>

				{#if message}
					<!-- Sticky so feedback is visible next to whatever control triggered it, not at the page foot. -->
					<div class="fp-settings-feedback">
						<p class="text-sm text-foreground" role="alert" data-testid="settings-message">
							{message}
						</p>
					</div>
				{/if}
			</div>
		</div>
	{:else if loadError}
		<InfoBanner variant="error" role="alert" class="mt-5">
			<p>{m.home_load_error()}</p>
			<button
				type="button"
				class="btn-secondary mt-3 text-sm"
				onclick={() => void loadSettingsPage()}
			>
				{m.common_retry()}
			</button>
		</InfoBanner>
	{:else}
		<div class="mt-5 space-y-6" aria-busy="true">
			<p class="sr-only" role="status">{m.common_loading()}</p>
			<div class="fp-skeleton h-40 w-full"></div>
			<div class="fp-skeleton h-28 w-full"></div>
			<div class="fp-skeleton h-28 w-full"></div>
		</div>
	{/if}
</main>

<style>
	.fp-settings-feedback {
		position: sticky;
		bottom: calc(var(--fp-bottom-nav-h) + 0.75rem);
		z-index: 5;
		padding: 10px 14px;
		background: var(--fp-paper);
		border: 1px solid var(--fp-border);
		border-radius: var(--fp-r-md);
		box-shadow: var(--fp-elevation-2);
	}
	@media (min-width: 600px) and (min-height: 501px) {
		.fp-settings-feedback {
			bottom: max(1rem, var(--fp-safe-bottom));
		}
	}
	@media (min-width: 1024px) and (min-height: 501px) {
		.fp-settings-layout {
			display: grid;
			grid-template-columns: 13.5rem minmax(0, 46rem);
			align-items: start;
			gap: 2rem;
		}
		.fp-settings-toc {
			position: sticky;
			top: calc(var(--fp-header-h) + 1.5rem);
			flex-direction: column;
			align-items: stretch;
		}
		.fp-settings-toc :global(.fp-jump-pill) {
			justify-content: flex-start;
			border-radius: var(--fp-r-md);
		}
		.fp-settings-sections {
			margin-top: 0;
		}
	}
	@media (orientation: landscape) and (max-height: 500px) {
		.fp-settings-feedback {
			bottom: max(0.5rem, var(--fp-safe-bottom));
		}
	}
</style>
