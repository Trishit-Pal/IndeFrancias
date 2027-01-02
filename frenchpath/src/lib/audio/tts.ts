// French speech output: studio pre-generated French MP3 clips (Kokoro-82M ff_siwis
// female + Piper MLS male) played from Cache Storage or same-origin /audio/* with
// transparent fallback to OS Web Speech API (or Capacitor native TTS).
import { isNativePlatform } from '$lib/platform';
import { nativeSpeakFrench, nativeStopSpeaking } from '$lib/platform/tts';
import {
	loadAudioManifest,
	parseStudioVoice,
	preloadAudioManifest,
	resolveStudioClipUrlSync,
	type StudioVoiceCode
} from './audioManifest';
import {
	hasCachedStudioClip,
	matchCachedStudioClip,
	probeStudioAudioAvailable
} from './audioSource';

export interface SpeakOptions {
	voiceUri?: string | null;
	rate?: number;
	/** Word-boundary callback — fires on the Web Speech path when supported. */
	onBoundary?: (charIndex: number) => void;
	/** Fires once playback finishes naturally (never fires on an explicit stopSpeaking() cancel). */
	onEnd?: () => void;
}

let cachedVoiceUri: string | null = null;
let cachedRate = 1;
let activeAudio: HTMLAudioElement | null = null;
let activeBlobUrl: string | null = null;
let playbackToken = 0;

export function configureTts(voiceUri: string | null, rate: number): void {
	cachedVoiceUri = voiceUri;
	cachedRate = clampRate(rate);
	preloadAudioManifest();
}

function clampRate(rate: number): number {
	return Math.min(1.25, Math.max(0.75, rate));
}

function hasSpeechSynthesis(): boolean {
	return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function ttsAvailable(): boolean {
	return isNativePlatform() || typeof Audio !== 'undefined' || hasSpeechSynthesis();
}

/** True when voice.lang starts with fr (fr-FR, fr-CA, etc.). */
export function isFrenchVoice(voice: SpeechSynthesisVoice): boolean {
	return /^fr/i.test(voice.lang);
}

/** All installed French OS voices, fr-FR first, then other fr-* locales. */
export function listFrenchVoices(
	voices: SpeechSynthesisVoice[] = getVoices()
): SpeechSynthesisVoice[] {
	const french = voices.filter(isFrenchVoice);
	return french.sort((a, b) => {
		const aFr = a.lang.toLowerCase().startsWith('fr-fr') ? 0 : 1;
		const bFr = b.lang.toLowerCase().startsWith('fr-fr') ? 0 : 1;
		if (aFr !== bFr) return aFr - bFr;
		if (a.localService !== b.localService) return a.localService ? -1 : 1;
		return a.name.localeCompare(b.name);
	});
}

function getVoices(): SpeechSynthesisVoice[] {
	if (!hasSpeechSynthesis()) return [];
	return window.speechSynthesis.getVoices();
}

/** Resolves when OS voices are populated (Chrome/Android loads async). */
export function voicesReady(timeoutMs = 3000): Promise<SpeechSynthesisVoice[]> {
	if (!hasSpeechSynthesis()) return Promise.resolve([]);

	const existing = listFrenchVoices();
	if (existing.length > 0) return Promise.resolve(existing);

	return new Promise((resolve) => {
		let settled = false;
		const finish = () => {
			if (settled) return;
			settled = true;
			window.speechSynthesis.removeEventListener('voiceschanged', onChange);
			clearTimeout(timer);
			resolve(listFrenchVoices());
		};
		const onChange = () => finish();
		const timer = setTimeout(finish, timeoutMs);
		window.speechSynthesis.addEventListener('voiceschanged', onChange);
		void window.speechSynthesis.getVoices();
	});
}

/**
 * Resolves to true when clear French audio is available: native TTS, an installed
 * OS French voice, a cached offline studio clip, or reachable same-origin studio audio.
 */
export async function hasFrenchVoice(timeoutMs = 800, sampleText?: string): Promise<boolean> {
	if (isNativePlatform()) return true;

	const studioVoice = parseStudioVoice(cachedVoiceUri);
	if (studioVoice !== null) {
		await loadAudioManifest().catch(() => null);
		if (sampleText) {
			const clipUrl = resolveStudioClipUrlSync(sampleText, studioVoice);
			if (clipUrl && (await hasCachedStudioClip(clipUrl))) return true;
		}
		if (await probeStudioAudioAvailable(studioVoice)) return true;
	}

	if (!hasSpeechSynthesis()) return false;
	const voices = await voicesReady(timeoutMs);
	return voices.length > 0;
}

/** Best default OS voice: first fr-FR local voice, else any fr voice. */
export function getDefaultFrenchVoiceUri(
	voices: SpeechSynthesisVoice[] = getVoices()
): string | null {
	const french = listFrenchVoices(voices);
	return french[0]?.voiceURI ?? null;
}

/** Pick OS voice by URI; rejects non-French voices. */
export function resolveFrenchVoice(
	voiceUri: string | null | undefined,
	voices: SpeechSynthesisVoice[] = getVoices()
): SpeechSynthesisVoice | null {
	const french = listFrenchVoices(voices);
	if (french.length === 0) return null;

	if (voiceUri) {
		const match = french.find((v) => v.voiceURI === voiceUri || v.name === voiceUri);
		if (match) return match;
	}

	return french[0];
}

function revokeActiveBlobUrl(): void {
	if (!activeBlobUrl) return;
	const url = activeBlobUrl;
	activeBlobUrl = null;
	try {
		URL.revokeObjectURL(url);
	} catch {
		// Ignore URL revocation errors in test stubs.
	}
}

function stopActiveAudio(): void {
	if (activeAudio) {
		const audio = activeAudio;
		activeAudio = null;
		audio.onended = null;
		audio.onerror = null;
		try {
			audio.pause();
			audio.currentTime = 0;
		} catch {
			// Ignore media element state errors during teardown.
		}
	}
	revokeActiveBlobUrl();
}

function speakViaOsFallback(
	text: string,
	rate: number,
	voiceUri: string | null | undefined,
	options: SpeakOptions,
	token: number
): void {
	if (token !== playbackToken) return;

	if (isNativePlatform()) {
		void nativeSpeakFrench(text, rate).then(() => {
			if (token === playbackToken) options.onEnd?.();
		});
		return;
	}

	if (!hasSpeechSynthesis()) {
		options.onEnd?.();
		return;
	}

	const voices = getVoices();
	const voice = resolveFrenchVoice(voiceUri, voices);
	const utterance = new SpeechSynthesisUtterance(text);
	utterance.lang = voice?.lang ?? 'fr-FR';
	utterance.rate = rate;
	if (voice) utterance.voice = voice;
	if (options.onBoundary) {
		utterance.onboundary = (event) => {
			if (token === playbackToken) options.onBoundary?.(event.charIndex);
		};
	}
	if (options.onEnd) {
		let ended = false;
		const finish = () => {
			if (ended || token !== playbackToken) return;
			ended = true;
			options.onEnd?.();
		};
		utterance.onend = finish;
		utterance.onerror = finish;
	}

	window.speechSynthesis.cancel();
	window.speechSynthesis.speak(utterance);
}

function startAudioElement(
	src: string,
	rate: number,
	token: number,
	onEnd: (() => void) | undefined,
	onFail: () => void
): void {
	let settled = false;
	const fail = () => {
		if (settled || token !== playbackToken) return;
		settled = true;
		stopActiveAudio();
		onFail();
	};

	const audio = new Audio(src);
	audio.playbackRate = rate;
	activeAudio = audio;

	audio.onended = () => {
		if (settled || token !== playbackToken) return;
		settled = true;
		if (activeAudio === audio) activeAudio = null;
		revokeActiveBlobUrl();
		onEnd?.();
	};
	audio.onerror = fail;

	try {
		const playPromise = audio.play();
		if (playPromise && typeof playPromise.catch === 'function') {
			playPromise.catch(fail);
		}
	} catch {
		fail();
	}
}

function playStudioClipUrl(
	url: string,
	text: string,
	rate: number,
	voiceUri: string | null | undefined,
	options: SpeakOptions,
	token: number
): void {
	if (token !== playbackToken) return;
	if (typeof Audio === 'undefined') {
		speakViaOsFallback(text, rate, voiceUri, options, token);
		return;
	}

	const fallbackToOs = () => speakViaOsFallback(text, rate, voiceUri, options, token);

	// Play same-origin `/audio/...` synchronously first (preserves iOS Safari tap gesture;
	// served offline by Workbox `frenchpath-audio`). If the SW has not claimed this tab yet,
	// fall back to reading Cache Storage directly into a revocable `blob:` URL before OS TTS.
	startAudioElement(url, rate, token, options.onEnd, () => {
		void matchCachedStudioClip(url)
			.then(async (cached) => {
				if (token !== playbackToken) return;
				if (!cached || typeof URL?.createObjectURL !== 'function') {
					fallbackToOs();
					return;
				}
				const blob = await cached.blob();
				if (token !== playbackToken) return;
				const blobUrl = URL.createObjectURL(blob);
				activeBlobUrl = blobUrl;
				startAudioElement(blobUrl, rate, token, options.onEnd, fallbackToOs);
			})
			.catch(fallbackToOs);
	});
}

function speakStudio(
	text: string,
	studioVoice: StudioVoiceCode,
	rate: number,
	voiceUri: string | null | undefined,
	options: SpeakOptions,
	token: number
): void {
	const syncUrl = resolveStudioClipUrlSync(text, studioVoice);
	if (syncUrl) {
		playStudioClipUrl(syncUrl, text, rate, voiceUri, options, token);
		return;
	}

	void loadAudioManifest()
		.then(() => {
			if (token !== playbackToken) return;
			const url = resolveStudioClipUrlSync(text, studioVoice);
			if (url) {
				playStudioClipUrl(url, text, rate, voiceUri, options, token);
			} else {
				speakViaOsFallback(text, rate, voiceUri, options, token);
			}
		})
		.catch(() => {
			speakViaOsFallback(text, rate, voiceUri, options, token);
		});
}

export function speakFrench(text: string, options: SpeakOptions = {}): void {
	if (!text.trim()) return;

	const token = ++playbackToken;
	stopActiveAudio();
	if (hasSpeechSynthesis()) window.speechSynthesis.cancel();

	const voiceUri = options.voiceUri !== undefined ? options.voiceUri : cachedVoiceUri;
	const rate = clampRate(options.rate ?? cachedRate);
	const studioVoice = parseStudioVoice(voiceUri);

	if (studioVoice !== null && typeof Audio !== 'undefined') {
		speakStudio(text, studioVoice, rate, voiceUri, options, token);
		return;
	}

	speakViaOsFallback(text, rate, voiceUri, options, token);
}

/** Stops any in-progress studio clip or OS speech cleanly without firing onEnd. */
export function stopSpeaking(): void {
	playbackToken += 1;
	stopActiveAudio();
	if (isNativePlatform()) {
		void nativeStopSpeaking();
		return;
	}
	if (hasSpeechSynthesis()) window.speechSynthesis.cancel();
}

/** Currently configured playback rate (from Settings) — for UI that paces itself without calling speakFrench. */
export function getConfiguredRate(): number {
	return cachedRate;
}
