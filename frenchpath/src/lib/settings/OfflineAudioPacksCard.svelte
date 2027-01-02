<script lang="ts">
	import { onDestroy } from 'svelte';
	import {
		DEFAULT_STUDIO_VOICE,
		parseStudioVoice,
		type AudioPackBand,
		type StudioVoiceCode
	} from '$lib/audio/audioManifest';
	import {
		downloadAudioPack,
		getAudioPackStatuses,
		removeAudioPack,
		type AudioPackStatus
	} from '$lib/audio/audioSource';
	import * as m from '$lib/paraglide/messages';

	let {
		ttsVoice,
		onMessage
	}: {
		ttsVoice: string | null;
		onMessage: (text: string) => void;
	} = $props();

	const activeVoice: StudioVoiceCode = $derived(parseStudioVoice(ttsVoice) ?? DEFAULT_STUDIO_VOICE);

	let statuses = $state<AudioPackStatus[]>([]);
	let busyBand = $state<AudioPackBand | null>(null);
	let downloadPct = $state(0);
	let mounted = true;
	let refreshSeq = 0;

	onDestroy(() => {
		mounted = false;
	});

	function formatMb(bytes: number): string {
		return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
	}

	function bandLabel(band: AudioPackBand): string {
		return band === 'EXAMS' ? m.settings_audio_packs_band_exams() : band;
	}

	async function refresh(voice: StudioVoiceCode) {
		const seq = ++refreshSeq;
		try {
			const next = await getAudioPackStatuses(voice);
			if (mounted && seq === refreshSeq) statuses = next;
		} catch {
			if (mounted && seq === refreshSeq) statuses = [];
		}
	}

	async function handleDownload(band: AudioPackBand) {
		if (busyBand) return;
		const voice = activeVoice;
		busyBand = band;
		downloadPct = 0;
		try {
			await downloadAudioPack(band, voice, (pct) => {
				if (mounted) downloadPct = pct;
			});
			await refresh(activeVoice);
		} catch {
			if (mounted) onMessage(m.settings_audio_packs_error());
		} finally {
			if (mounted) busyBand = null;
		}
	}

	async function handleRemove(band: AudioPackBand) {
		if (busyBand) return;
		const voice = activeVoice;
		busyBand = band;
		try {
			await removeAudioPack(band, voice);
			await refresh(activeVoice);
		} finally {
			if (mounted) busyBand = null;
		}
	}

	$effect(() => {
		void refresh(activeVoice);
	});
</script>

<div class="mt-5 border-t border-border pt-4" data-testid="offline-audio-packs">
	<h3 class="text-sm font-semibold text-foreground">{m.settings_audio_packs_title()}</h3>
	<p class="mt-1 text-sm text-muted">{m.settings_audio_packs_desc()}</p>

	{#if statuses.length > 0}
		<ul class="mt-3 divide-y divide-border rounded-[12px] border border-border">
			{#each statuses as pack (pack.band)}
				<li class="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm">
					<div class="min-w-0">
						<span class="font-semibold text-foreground">{bandLabel(pack.band)}</span>
						<span class="fp-figure ml-2 text-xs text-muted">{formatMb(pack.totalBytes)}</span>
					</div>
					<div class="flex items-center gap-2">
						{#if pack.ready}
							<span
								class="rounded-full bg-subtle px-2.5 py-1 text-xs font-medium text-foreground"
								data-testid="audio-pack-ready-{pack.band}"
							>
								{m.settings_audio_packs_ready()}
							</span>
							<button
								type="button"
								class="btn-secondary text-xs"
								disabled={busyBand !== null}
								onclick={() => void handleRemove(pack.band)}
								data-testid="audio-pack-remove-{pack.band}"
							>
								{m.settings_audio_packs_remove()}
							</button>
						{:else}
							<button
								type="button"
								class="btn-secondary text-xs"
								disabled={busyBand !== null}
								aria-busy={busyBand === pack.band}
								onclick={() => void handleDownload(pack.band)}
								data-testid="audio-pack-download-{pack.band}"
							>
								{busyBand === pack.band
									? m.settings_audio_packs_downloading({ pct: String(downloadPct) })
									: m.settings_audio_packs_download()}
							</button>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</div>
