// Same-origin studio audio cache and per-CEFR offline pack downloads.
// Mirrors src/lib/speech/modelSource.ts: all clips live under same-origin /audio/*
// (strict default-src 'self' CSP) and share the Workbox runtime audio cache
// (`frenchpath-audio`, maxEntries: 3200) so downloaded packs are served directly
// by the Service Worker in Airplane Mode.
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

export const AUDIO_PACK_CACHE_NAME = 'frenchpath-audio';
export const LEGACY_AUDIO_PACK_CACHE_NAME = 'fp-audio-packs';
const AUDIO_CACHE_NAMES = [AUDIO_PACK_CACHE_NAME, LEGACY_AUDIO_PACK_CACHE_NAME] as const;
const CONCURRENT_FETCHES = 6;

export interface AudioPackStatus {
	band: AudioPackBand;
	clipCount: number;
	cachedCount: number;
	totalBytes: number;
	ready: boolean;
}

const availabilityProbes = new Map<StudioVoiceCode, Promise<boolean>>();

/** Resets cached studio-audio reachability probes (used in unit tests). */
export function resetStudioAudioProbe(): void {
	availabilityProbes.clear();
}

/** True when a clip is already stored in Cache Storage. */
export async function hasCachedStudioClip(url: string): Promise<boolean> {
	return (await matchCachedStudioClip(url)) !== null;
}

/** Reads a cached studio audio Response from Cache Storage if available, else null. */
export async function matchCachedStudioClip(url: string): Promise<Response | null> {
	if (typeof caches === 'undefined') return null;
	try {
		for (const name of AUDIO_CACHE_NAMES) {
			const cache = await caches.open(name);
			const hit = await cache.match(url);
			if (hit) return hit.clone();
		}
	} catch {
		return null;
	}
	return null;
}

/**
 * Checks whether same-origin `/audio/` clips are served by this host for `voice`.
 * Clears failed probes so transient 4G / offline drops retry cleanly when connectivity returns.
 */
export async function probeStudioAudioAvailable(
	voice: StudioVoiceCode = DEFAULT_STUDIO_VOICE
): Promise<boolean> {
	if (typeof fetch === 'undefined') return false;
	const previewUrl = await resolveStudioClipUrl(SETTINGS_PREVIEW_TEXT, voice).catch(() => null);
	if (!previewUrl) return false;
	if (await hasCachedStudioClip(previewUrl)) return true;
	if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;

	const existing = availabilityProbes.get(voice);
	if (existing) return existing;

	const probe = fetch(previewUrl, { method: 'HEAD' })
		.then((res) => {
			if (!res.ok) return false;
			const ct = (res.headers.get('content-type') ?? '').toLowerCase();
			return !ct.includes('text/html');
		})
		.catch(() => false)
		.then((ok) => {
			if (!ok) availabilityProbes.delete(voice);
			return ok;
		});

	availabilityProbes.set(voice, probe);
	return probe;
}

export async function getAudioPackStatuses(
	voice: StudioVoiceCode = DEFAULT_STUDIO_VOICE
): Promise<AudioPackStatus[]> {
	const manifest = await loadAudioManifest();
	const keys = new Set<string>();
	if (typeof caches !== 'undefined') {
		for (const name of AUDIO_CACHE_NAMES) {
			const cache = await caches.open(name);
			for (const req of await cache.keys()) {
				keys.add(new URL(req.url).pathname);
			}
		}
	}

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

/** Downloads all clips for one CEFR band into `frenchpath-audio` Cache Storage. */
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
	availabilityProbes.set(voice, Promise.resolve(true));
}

/** Deletes one CEFR band's clips from studio audio Cache Storage. */
export async function removeAudioPack(
	band: AudioPackBand,
	voice: StudioVoiceCode = DEFAULT_STUDIO_VOICE
): Promise<void> {
	if (typeof caches === 'undefined') return;
	const urls = await getBandClipUrls(band, voice);
	for (const name of AUDIO_CACHE_NAMES) {
		const cache = await caches.open(name);
		await Promise.all(urls.map((url) => cache.delete(url)));
	}
}
