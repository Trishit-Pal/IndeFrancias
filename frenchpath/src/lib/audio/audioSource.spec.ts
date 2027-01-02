import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	AUDIO_PACK_CACHE_NAME,
	downloadAudioPack,
	getAudioPackStatuses,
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
	it('downloads and removes a CEFR audio pack into fp-audio-packs Cache Storage', async () => {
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
		expect(AUDIO_PACK_CACHE_NAME).toBe('fp-audio-packs');
	});
});
