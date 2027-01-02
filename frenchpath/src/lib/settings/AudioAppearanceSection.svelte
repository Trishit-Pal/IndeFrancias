<script lang="ts">
	import {
		settingsRepo,
		type CelebrationLevel,
		type Settings,
		type Theme,
		type UiLanguage
	} from '$lib/db';
	import { UI_LANGUAGES } from '$lib/i18n/languages';
	import { uiLanguageLabel } from '$lib/profile/types';
	import { speakFrench, ttsAvailable } from '$lib/audio/tts';
	import {
		SETTINGS_PREVIEW_TEXT,
		STUDIO_VOICE_FEMALE_URI,
		STUDIO_VOICE_MALE_URI
	} from '$lib/audio/audioManifest';
	import OfflineAudioPacksCard from './OfflineAudioPacksCard.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import * as m from '$lib/paraglide/messages';
	import { getLocale, setLocale } from '$lib/paraglide/runtime';

	let {
		settings,
		frenchVoices,
		onUpdate,
		onMessage
	}: {
		settings: Settings;
		frenchVoices: readonly { uri: string; label: string }[];
		onUpdate: (patch: Partial<Settings>) => Promise<void>;
		onMessage: (text: string) => void;
	} = $props();

	const languages = UI_LANGUAGES;
	const canSpeak = ttsAvailable();
	const currentLocale = getLocale() as UiLanguage;

	const themeOptions: { value: Theme; label: () => string }[] = [
		{ value: 'system', label: m.settings_theme_system },
		{ value: 'light', label: m.settings_theme_light },
		{ value: 'dark', label: m.settings_theme_dark }
	];

	let previewingVoice = $state(false);
	let audioSpeedOverride = $state<number | null>(null);
	const audioSpeedDisplay = $derived(audioSpeedOverride ?? settings.audioSpeed);
	const selectedVoiceValue = $derived(settings.ttsVoice ?? STUDIO_VOICE_FEMALE_URI);

	async function changeLanguage(event: Event) {
		const value = (event.currentTarget as HTMLSelectElement).value as UiLanguage;
		try {
			await settingsRepo.saveSettings({ uiLanguage: value });
			setLocale(value);
		} catch {
			onMessage(m.save_failed_banner());
		}
	}

	function previewVoice() {
		if (!canSpeak) return;
		previewingVoice = true;
		speakFrench(SETTINGS_PREVIEW_TEXT, {
			onEnd: () => (previewingVoice = false)
		});
	}
</script>

<section id="appearance" class="surface-card fp-anchor-section p-5" data-testid="tts-section">
	<h2 class="fp-serif text-lg font-semibold text-balance text-foreground">
		{m.settings_section_appearance_audio()}
	</h2>

	<div class="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-[repeat(2,minmax(0,1fr))]">
		<div class="min-w-0">
			<label class="block text-sm text-muted" for="language">
				{m.settings_ui_language_label()}
			</label>
			<select
				id="language"
				class="field-input mt-1"
				value={currentLocale}
				onchange={changeLanguage}
				data-testid="language-select"
			>
				{#each languages as lang (lang)}
					<option value={lang}>{uiLanguageLabel(lang)}</option>
				{/each}
			</select>
		</div>

		<div>
			<label class="block text-sm text-muted" for="theme">
				{m.settings_theme()}
			</label>
			<select
				id="theme"
				class="field-input mt-1"
				value={settings.theme}
				onchange={(e) => onUpdate({ theme: e.currentTarget.value as Theme })}
				data-testid="theme-select"
			>
				{#each themeOptions as opt (opt.value)}
					<option value={opt.value}>{opt.label()}</option>
				{/each}
			</select>
		</div>

		<div>
			<label class="block text-sm text-muted" for="celebration">
				{m.settings_celebration()}
			</label>
			<select
				id="celebration"
				class="field-input mt-1"
				value={settings.celebrationLevel}
				onchange={(e) => onUpdate({ celebrationLevel: e.currentTarget.value as CelebrationLevel })}
				data-testid="celebration-select"
			>
				<option value="full">{m.settings_celebration_full()}</option>
				<option value="minimal">{m.settings_celebration_minimal()}</option>
			</select>
		</div>

		<div class="flex items-end">
			<label class="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3">
				<span class="text-sm text-foreground">{m.settings_reduce_motion_label()}</span>
				<input
					type="checkbox"
					class="h-5 w-5 accent-primary"
					checked={settings.reduceMotion}
					onchange={(e) => onUpdate({ reduceMotion: e.currentTarget.checked })}
					data-testid="reduce-motion"
				/>
			</label>
		</div>
	</div>

	<div class="mt-5 border-t border-border pt-4">
		<h3 class="text-sm font-semibold text-foreground">{m.settings_tts_section()}</h3>
		<p class="mt-1 text-sm text-muted">{m.settings_tts_desc()}</p>

		<div class="mt-3 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-[repeat(2,minmax(0,1fr))]">
			<div class="min-w-0">
				<label class="block text-sm text-muted" for="tts-voice">
					{m.settings_tts_voice()}
				</label>
				<select
					id="tts-voice"
					class="field-input mt-1"
					value={selectedVoiceValue}
					onchange={(e) => {
						const v = e.currentTarget.value;
						void onUpdate({ ttsVoice: v === STUDIO_VOICE_FEMALE_URI ? null : v });
					}}
					data-testid="tts-voice-select"
				>
					<optgroup label={m.settings_tts_studio_group()}>
						<option value={STUDIO_VOICE_FEMALE_URI}>{m.settings_tts_voice_studio_f()}</option>
						<option value={STUDIO_VOICE_MALE_URI}>{m.settings_tts_voice_studio_m()}</option>
					</optgroup>
					{#if frenchVoices.length > 0}
						<optgroup label={m.settings_tts_device_group()}>
							{#each frenchVoices as voice (voice.uri)}
								<option value={voice.uri}>{voice.label}</option>
							{/each}
						</optgroup>
					{/if}
				</select>
			</div>

			<div>
				<label class="block text-sm text-muted" for="tts-speed">
					{m.settings_tts_speed()} (<span class="fp-figure">
						{audioSpeedDisplay.toFixed(2)}×
					</span>)
				</label>
				<input
					id="tts-speed"
					type="range"
					min="0.75"
					max="1.25"
					step="0.05"
					class="mt-1 min-h-11 w-full accent-primary"
					value={audioSpeedDisplay}
					oninput={(e) => (audioSpeedOverride = Number(e.currentTarget.value))}
					onchange={(e) => {
						const speed = Number(e.currentTarget.value);
						audioSpeedOverride = null;
						void onUpdate({ audioSpeed: speed });
					}}
					data-testid="tts-speed-slider"
				/>
			</div>
		</div>

		<button
			type="button"
			class="btn-secondary mt-3 gap-2 text-sm {previewingVoice ? 'fp-tts-pulse' : ''}"
			data-testid="tts-preview"
			disabled={!canSpeak}
			onclick={previewVoice}
		>
			<Icon name="speaker" size={16} />
			{m.settings_tts_preview()}
		</button>

		{#if canSpeak && frenchVoices.length === 0}
			<details
				class="mt-3 rounded-lg border border-border bg-subtle px-3 py-2 text-xs text-muted"
				data-testid="tts-missing-voice-guide"
			>
				<summary class="flex min-h-10 cursor-pointer items-center font-semibold text-foreground">
					{m.settings_tts_missing_title()}
				</summary>
				<p class="mt-1.5">{m.settings_tts_missing_intro()}</p>
				<ul class="mt-2 list-disc space-y-1 pl-4">
					<li>{m.settings_tts_missing_android()}</li>
					<li>{m.settings_tts_missing_ios()}</li>
					<li>{m.settings_tts_missing_desktop()}</li>
				</ul>
			</details>
		{/if}
	</div>

	<OfflineAudioPacksCard ttsVoice={settings.ttsVoice} {onMessage} />
</section>
