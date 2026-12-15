<script lang="ts">
	import { onMount } from 'svelte';
	import type { Exercise } from '$lib/content/schema';
	import type { ExerciseResponse } from '$lib/lesson/engine';
	import type { Lexicon } from '$lib/content/lexicon';
	import { speakFrench, stopSpeaking, ttsAvailable } from '$lib/audio/tts';
	import { preloadAsr, hasAsrStub } from '$lib/speech/asr';
	import { startRecording, type Recording } from '$lib/speech/recordAndScore';
	import { getModelStatus, downloadModel } from '$lib/speech/modelSource';
	import type { PronunciationScore } from '$lib/speech/score';
	import { MODEL_SIZE_MB } from '$lib/speech/modelManifest';
	import GlossText from '$lib/components/GlossText.svelte';
	import IconButton from '$lib/components/IconButton.svelte';
	import * as m from '$lib/paraglide/messages';
	import Icon from '$lib/components/Icon.svelte';

	let {
		exercise,
		response = $bindable(),
		submitted,
		lexicon
	}: {
		exercise: Extract<Exercise, { type: 'speak' }>;
		response: ExerciseResponse | null;
		submitted: boolean;
		lexicon: Lexicon;
	} = $props();

	type ModelStatus = 'checking' | 'ready' | 'needs-download' | 'downloading' | 'failed';
	let modelStatus = $state<ModelStatus>('checking');
	let downloadPct = $state(0);
	let recording = $state(false);
	let busy = $state(false);
	let score = $state<PronunciationScore | null>(null);
	let asrFailed = $state(false);
	let skipDownload = $state(false);
	let playing = $state(false);

	let recorder: Recording | null = null;
	let abortCtl: AbortController | null = null; // cancels a getUserMedia still pending
	let starting = false; // guards the async gap between tap and recording=true

	const canSpeak = ttsAvailable();

	onMount(() => {
		let cancelled = false;
		if (hasAsrStub()) {
			modelStatus = 'ready';
		} else {
			getModelStatus()
				.then((s) => {
					if (cancelled) return;
					modelStatus = s;
					if (s === 'ready') {
						void preloadAsr().catch(() => {
							if (!cancelled) asrFailed = true;
						});
					}
				})
				.catch(() => {
					if (!cancelled) modelStatus = 'failed';
				});
		}
		return () => {
			cancelled = true;
			abortCtl?.abort();
			recorder?.cancel();
			stopSpeaking();
		};
	});

	function play() {
		playing = true;
		speakFrench(exercise.audioText ?? exercise.phrase, { onEnd: () => (playing = false) });
	}

	async function startDownload() {
		modelStatus = 'downloading';
		downloadPct = 0;
		try {
			await downloadModel((pct) => (downloadPct = pct));
			modelStatus = 'ready';
		} catch {
			modelStatus = 'failed';
		}
	}

	async function toggleRecord() {
		if (submitted || busy || starting) return;
		if (recording) {
			await stopRecording();
			return;
		}
		starting = true;
		const ctl = new AbortController();
		abortCtl = ctl;
		try {
			recorder = await startRecording(ctl.signal);
		} catch (err) {
			// aborted by unmount: stay silent
			if (!(err instanceof DOMException && err.name === 'AbortError')) asrFailed = true;
			return;
		} finally {
			// Safe: the only code between here and recording=true is synchronous,
			// so no second tap can interleave once the guard drops.
			starting = false;
		}
		recording = true;
	}

	async function stopRecording() {
		const active = recorder;
		recorder = null;
		recording = false;
		if (!active) return;
		busy = true;
		try {
			score = await active.stop(exercise.phrase);
			response = { type: 'speak', overall: score.overall };
		} catch {
			asrFailed = true;
		} finally {
			busy = false;
		}
	}

	function selfAssess(ok: boolean) {
		response = { type: 'speak', overall: 'retry', selfOk: ok };
	}

	function retryFallback() {
		asrFailed = false;
		skipDownload = false;
		if (modelStatus === 'failed') modelStatus = 'needs-download';
		score = null;
		response = null;
	}
</script>

<div class="space-y-4" data-testid="speak-exercise">
	<div class="flex items-start justify-between gap-3">
		<GlossText
			text={exercise.phrase}
			{lexicon}
			class="fp-quote-fr min-w-0 flex-1 text-xl break-words text-foreground"
		/>
		{#if canSpeak}
			<button
				type="button"
				class="btn-secondary shrink-0 {playing ? 'fp-tts-pulse' : ''}"
				onclick={play}
				data-testid="speak-play"
				aria-label={m.audio_play()}
			>
				<Icon name="speaker" size={18} />
			</button>
		{/if}
	</div>

	{#if (modelStatus === 'needs-download' || modelStatus === 'downloading') && !skipDownload}
		<div class="surface-card space-y-3 p-4" data-testid="speak-download-card">
			<p class="font-semibold text-foreground">{m.speak_pack_title()}</p>
			<p class="text-sm text-muted">{m.speak_pack_body({ size: MODEL_SIZE_MB })}</p>
			{#if modelStatus === 'downloading'}
				<div
					class="h-2 w-full overflow-hidden rounded-full bg-subtle"
					role="progressbar"
					aria-valuenow={downloadPct}
					aria-valuemin={0}
					aria-valuemax={100}
				>
					<div class="h-full bg-primary" style="width: {downloadPct}%"></div>
				</div>
				<p class="text-sm text-muted" aria-live="polite">
					{m.speak_pack_progress({ pct: downloadPct })}
				</p>
			{:else}
				<div class="flex flex-wrap gap-2">
					<button
						type="button"
						class="btn-primary text-sm"
						data-testid="speak-download-confirm"
						onclick={startDownload}
					>
						{m.speak_pack_download()}
					</button>
					<button
						type="button"
						class="btn-secondary text-sm"
						data-testid="speak-skip-download"
						onclick={() => (skipDownload = true)}
					>
						{m.speak_skip_download()}
					</button>
				</div>
			{/if}
		</div>
	{:else if modelStatus === 'ready' && !asrFailed && !skipDownload}
		<IconButton
			icon={recording ? 'stop' : 'mic'}
			label={recording ? m.speak_stop() : m.speak_record()}
			pressed={recording}
			disabled={submitted || busy}
			testid="speak-record"
			onclick={toggleRecord}
		/>
		{#if busy}
			<p class="text-sm text-muted" aria-live="polite">{m.speak_transcribing()}</p>
		{/if}
	{/if}

	{#if score}
		<div class="fp-speak-chips flex flex-wrap gap-2" role="status" aria-live="polite">
			{#each score.words as wv, i (wv.expected + i)}
				<span
					class="fp-chip fp-chip--{wv.verdict}"
					data-testid="speak-word-chip"
					data-verdict={wv.verdict}
					style="--fp-chip-i: {i}"
				>
					{wv.expected}
				</span>
			{/each}
		</div>
		<p class="sr-only" aria-live="polite">
			{score.overall === 'good'
				? m.speak_result_good()
				: score.overall === 'partial'
					? m.speak_result_partial()
					: m.speak_result_retry()}
		</p>
	{/if}

	{#if asrFailed || modelStatus === 'failed' || skipDownload}
		<div class="surface-card space-y-3 p-4" data-testid="speak-fallback">
			<p class="text-foreground">{m.speak_fallback_prompt()}</p>
			<div class="flex flex-wrap gap-2">
				<button
					type="button"
					class="btn-secondary text-sm"
					data-testid="speak-fallback-yes"
					disabled={submitted}
					onclick={() => selfAssess(true)}
				>
					{m.speak_fallback_yes()}
				</button>
				<button
					type="button"
					class="btn-secondary text-sm"
					data-testid="speak-fallback-retry"
					disabled={submitted}
					onclick={retryFallback}
				>
					{m.speak_fallback_retry()}
				</button>
			</div>
		</div>
	{/if}
</div>

<style>
	.fp-chip {
		display: inline-flex;
		align-items: center;
		padding: 6px 14px;
		border-radius: var(--fp-r-pill);
		font-weight: 600;
		color: var(--fp-ink);
		animation: fp-chip-in 220ms var(--fp-ease-out) backwards;
		animation-delay: calc(var(--fp-chip-i, 0) * 60ms);
	}
	.fp-chip--good {
		background: color-mix(in srgb, var(--fp-sage) 30%, var(--fp-paper));
	}
	.fp-chip--unclear {
		background: color-mix(in srgb, var(--fp-saffron) 30%, var(--fp-paper));
	}
	.fp-chip--missed {
		background: color-mix(in srgb, var(--fp-error) 24%, var(--fp-paper));
	}

	@keyframes fp-chip-in {
		from {
			opacity: 0;
			transform: translateY(4px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.fp-chip {
			animation: none;
		}
	}
</style>
