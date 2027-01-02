// Same-origin studio audio cache and per-CEFR offline pack downloads.
// Mirrors src/lib/speech/modelSource.ts: all clips live under same-origin /audio/*
// (strict default-src 'self' CSP), cached in Cache Storage (`fp-audio-packs` for
// explicit offline downloads, `frenchpath-audio` for Workbox runtime caching).
import {
	AUDIO_PACK_BANDS,
	DEFAULT_STUDIO_VOICE,
	SETTINGS_PREVIEW_TEXT,
	getBandClipUrls,
	loadAudioManifest,
	resolveStudioClipUrl,
	type AudioPackBand,
	type StudioVoiceCode
} from './audioManifest';

export const AUDIO_PACK_CACHE_NAME = 'fp-audio-packs';
export const RUNTIME_AUDIO_CACHE_NAME = 'frenchpath-audio';
const CONCURRENT_FETCHES = 6;

export interface AudioPackStatus {
	band: AudioPackBand;
	clipCount: number;
	cachedCount: number;
	totalBytes: number;
	ready: boolean;
}

let availabilityProbe: Promise<boolean> | null = null;

/** Resets cached studio-audio reachability probe (used in unit tests). */
export function resetStudioAudioProbe(): void {
	availabilityProbe = null;
}

/** True when a clip is already stored in either offline-packs or Workbox runtime audio cache. */
export async function hasCachedStudioClip(url: string): Promise<boolean> {
	if (typeof caches === 'undefined') return false;
	try {
		for (const name of [AUDIO_PACK_CACHE_NAME, RUNTIME_AUDIO_CACHE_NAME]) {
			const cache = await caches.open(name);
			if (await cache.match(url)) return true;
		}
	} catch {
		return false;
	}
	return false;
}

/** Reads a cached audio blob URL from Cache Storage if available, else null. */
export async function matchCachedStudioClip(url: string): Promise<Response | null> {
	if (typeof caches === 'undefined') return null;
	try {
		for (const name of [AUDIO_PACK_CACHE_NAME, RUNTIME_AUDIO_CACHE_NAME]) {
			const cache = await caches.open(name);
			const hit = await cache.match(url);
			if (hit) return hit;
		}
	} catch {
		return null;
	}
	return null;
}

/**
 * Checks once per session whether same-origin `/audio/` clips are served by this host.
 * Returns false on plain local dev builds that haven't run `npm run audio:fetch`,
 * or when offline without cached clips — letting exercises surface text fallback cleanly.
 */
export async function probeStudioAudioAvailable(
	voice: StudioVoiceCode = DEFAULT_STUDIO_VOICE
): Promise<boolean> {
	if (typeof fetch === 'undefined') return false;
	const previewUrl = await resolveStudioClipUrl(SETTINGS_PREVIEW_TEXT, voice).catch(() => null);
	if (!previewUrl) return false;
	if (await hasCachedStudioClip(previewUrl)) return true;
	if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;

	if (!availabilityProbe) {
		availabilityProbe = fetch(previewUrl, { method: 'HEAD' })
			.then((res) => {
				if (!res.ok) return false;
				const ct = (res.headers.get('content-type') ?? '').toLowerCase();
				// Guard against SPA HTML fallback returning 200 text/html.
				return !ct.includes('text/html');
			})
			.catch(() => false);
	}
	return availabilityProbe;
}

export async function getAudioPackStatuses(
	voice: StudioVoiceCode = DEFAULT_STUDIO_VOICE
): Promise<AudioPackStatus[]> {
	const manifest = await loadAudioManifest();
	const cache = typeof caches !== 'undefined' ? await caches.open(AUDIO_PACK_CACHE_NAME) : null;
	const keys = cache
		? new Set((await cache.keys()).map((req) => new URL(req.url).pathname))
		: new Set<string>();

	const statuses: AudioPackStatus[] = [];
	for (const band of AUDIO_PACK_BANDS) {
		const stats = manifest.packs[band];
		const urls = await getBandClipUrls(band, voice);
		let cachedCount = 0;
		for (const u of urls) {
			if (keys.has(u)) cachedCount += 1;
		}
		statuses.push({
			band,
			clipCount: stats.count,
			cachedCount,
			totalBytes: voice === 'f' ? stats.bytesF : stats.bytesM,
			ready: urls.length > 0 && cachedCount >= urls.length
		});
	}
	return statuses;
}

/** Downloads all clips for one CEFR band into `fp-audio-packs` Cache Storage. */
export async function downloadAudioPack(
	band: AudioPackBand,
	voice: StudioVoiceCode = DEFAULT_STUDIO_VOICE,
	onProgress?: (pct: number) => void
): Promise<void> {
	if (typeof caches === 'undefined') {
		throw new Error('Offline Cache Storage is unavailable in this browser.');
	}
	const urls = await getBandClipUrls(band, voice);
	if (urls.length === 0) return;

	const cache = await caches.open(AUDIO_PACK_CACHE_NAME);
	let nextIdx = 0;
	let completed = 0;

	async function worker(): Promise<void> {
		while (nextIdx < urls.length) {
			const url = urls[nextIdx++]!;
			if (!(await cache.match(url))) {
				const res = await fetch(url);
				const ct = (res.headers.get('content-type') ?? '').toLowerCase();
				if (!res.ok || ct.includes('text/html')) {
					throw new Error(`Audio clip fetch failed for ${url} (HTTP ${res.status})`);
				}
				await cache.put(url, res);
			}
			completed += 1;
			onProgress?.(Math.min(100, Math.round((completed / urls.length) * 100)));
		}
	}

	const workers = Array.from({ length: Math.min(CONCURRENT_FETCHES, urls.length) }, () => worker());
	await Promise.all(workers);
	availabilityProbe = Promise.resolve(true);
}

/** Deletes one CEFR band's clips from `fp-audio-packs` Cache Storage. */
export async function removeAudioPack(
	band: AudioPackBand,
	voice: StudioVoiceCode = DEFAULT_STUDIO_VOICE
): Promise<void> {
	if (typeof caches === 'undefined') return;
	const urls = await getBandClipUrls(band, voice);
	const cache = await caches.open(AUDIO_PACK_CACHE_NAME);
	await Promise.all(urls.map((url) => cache.delete(url)));
}
