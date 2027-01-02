import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	AUDIO_PACK_CACHE_NAME,
	LEGACY_AUDIO_PACK_CACHE_NAME,
	downloadAudioPack,
	getAudioPackStatuses,
	matchCachedStudioClip,
	probeStudioAudioAvailable,
	removeAudioPack,
	resetStudioAudioProbe
} from './audioSource';
import { getBandClipUrls } from './audioManifest';

function createMemoryCaches() {
	const buckets = new Map<string, Map<string, Response>>();
	return {
		open: async (name: string) => {
			if (!buckets.has(name)) buckets.set(name, new Map());
			const store = buckets.get(name)!;
			return {
				match: async (url: string) => store.get(url),
				put: async (url: string, res: Response) => {
					store.set(url, res);
				},
				delete: async (url: string) => store.delete(url),
				keys: async () =>
					[...store.keys()].map((u) => new Request(`https://frenchpath.vercel.app${u}`))
			};
		}
	};
}

afterEach(() => {
	vi.unstubAllGlobals();
	resetStudioAudioProbe();
});

describe('audioSource', () => {
	it('downloads and removes a CEFR audio pack into frenchpath-audio Cache Storage', async () => {
		const memCaches = createMemoryCaches();
		vi.stubGlobal('caches', memCaches);
		vi.stubGlobal(
			'fetch',
			vi.fn(
				async () =>
					new Response(new Uint8Array([0xff, 0xfb]), {
						status: 200,
						headers: { 'content-type': 'audio/mpeg' }
					})
			)
		);

		const progressValues: number[] = [];
		await downloadAudioPack('EXAMS', 'f', (pct) => progressValues.push(pct));
		expect(progressValues.at(-1)).toBe(100);

		const afterDownload = await getAudioPackStatuses('f');
		const examsStatus = afterDownload.find((s) => s.band === 'EXAMS')!;
		expect(examsStatus.ready).toBe(true);
		expect(examsStatus.cachedCount).toBe((await getBandClipUrls('EXAMS', 'f')).length);

		await removeAudioPack('EXAMS', 'f');
		const afterRemove = await getAudioPackStatuses('f');
		expect(afterRemove.find((s) => s.band === 'EXAMS')?.ready).toBe(false);
		expect(afterRemove.find((s) => s.band === 'EXAMS')?.cachedCount).toBe(0);
	});

	it('rejects HTML SPA fallback responses when probing or downloading audio', async () => {
		vi.stubGlobal('caches', createMemoryCaches());
		vi.stubGlobal(
			'fetch',
			vi.fn(
				async () =>
					new Response('<html>200 shell</html>', {
						status: 200,
						headers: { 'content-type': 'text/html' }
					})
			)
		);

		expect(await probeStudioAudioAvailable('f')).toBe(false);
		await expect(downloadAudioPack('EXAMS', 'f')).rejects.toThrow(/Audio clip fetch failed/);
		expect(AUDIO_PACK_CACHE_NAME).toBe('frenchpath-audio');
	});

	it('retries probeStudioAudioAvailable after transient failure and isolates f vs m voices', async () => {
		vi.stubGlobal('caches', createMemoryCaches());
		let failFemaleOnce = true;
		const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
			const url = String(input);
			if (url.includes('/f_') && failFemaleOnce) {
				failFemaleOnce = false;
				throw new Error('transient 4G drop');
			}
			if (url.includes('/m_')) {
				return new Response('missing', { status: 404 });
			}
			return new Response(new Uint8Array([0xff, 0xfb]), {
				status: 200,
				headers: { 'content-type': 'audio/mpeg' }
			});
		});
		vi.stubGlobal('fetch', fetchSpy);

		// First female probe fails transiently and must NOT stick as false.
		expect(await probeStudioAudioAvailable('f')).toBe(false);
		// Male probe is tracked separately.
		expect(await probeStudioAudioAvailable('m')).toBe(false);
		// Second female probe retries and succeeds, then caches true.
		expect(await probeStudioAudioAvailable('f')).toBe(true);
		const callsAfterRecovery = fetchSpy.mock.calls.length;
		expect(await probeStudioAudioAvailable('f')).toBe(true);
		expect(fetchSpy.mock.calls.length).toBe(callsAfterRecovery);
	});

	it('reads and removes legacy fp-audio-packs cache entries seamlessly', async () => {
		const memCaches = createMemoryCaches();
		vi.stubGlobal('caches', memCaches);
		const urls = await getBandClipUrls('EXAMS', 'f');
		const firstUrl = urls[0]!;
		const legacyCache = await memCaches.open(LEGACY_AUDIO_PACK_CACHE_NAME);
		await legacyCache.put(
			firstUrl,
			new Response(new Uint8Array([0xff, 0xfb]), {
				status: 200,
				headers: { 'content-type': 'audio/mpeg' }
			})
		);

		const hit = await matchCachedStudioClip(firstUrl);
		expect(hit).not.toBeNull();

		await removeAudioPack('EXAMS', 'f');
		expect(await matchCachedStudioClip(firstUrl)).toBeNull();
	});
});
