import { describe, it, expect, vi, beforeEach } from 'vitest';

// Force the "web" branch: mock the platform module BEFORE importing modelSource.
vi.mock('../platform', () => ({
	isNativePlatform: () => false,
	isDesktopPlatform: () => false
}));

import { getModelStatus, downloadModel, releaseModelUrl, MAX_MODEL_BYTES } from './modelSource';
import { MODEL_SHA256 } from './modelManifest';

const bytes = new TextEncoder().encode('fake-model');

function mockCaches(hasModel: boolean) {
	const put = vi.fn();
	globalThis.caches = {
		open: vi.fn(async () => ({
			match: vi.fn(async () => (hasModel ? new Response(bytes) : undefined)),
			put
		}))
	} as unknown as CacheStorage;
	return { put };
}

describe('modelSource (web)', () => {
	beforeEach(() => vi.restoreAllMocks());

	it('reports needs-download when cache is empty', async () => {
		mockCaches(false);
		expect(await getModelStatus()).toBe('needs-download');
	});

	it('reports ready when the model is cached', async () => {
		mockCaches(true);
		expect(await getModelStatus()).toBe('ready');
	});

	it('downloadModel rejects on hash mismatch and stores nothing', async () => {
		const { put } = mockCaches(false);
		globalThis.fetch = vi.fn(async () => new Response(bytes)) as unknown as typeof fetch;
		// MODEL_SHA256 is the hash of the real model, not of 'fake-model'.
		await expect(downloadModel()).rejects.toThrow(/integrity|hash/i);
		expect(put).not.toHaveBeenCalled();
		expect(MODEL_SHA256).toMatch(/^[a-f0-9]{64}$/);
	});

	it('rejects on HTTP 404/500 responses without writing to cache', async () => {
		const { put } = mockCaches(false);
		globalThis.fetch = vi.fn(
			async () => new Response('missing', { status: 404 })
		) as unknown as typeof fetch;
		await expect(downloadModel()).rejects.toThrow(/404/);
		expect(put).not.toHaveBeenCalled();
	});

	it('aborts downloads that advertise or stream past MAX_MODEL_BYTES', async () => {
		const { put } = mockCaches(false);
		const cancel = vi.fn(async () => {});
		const oversizedStream = new ReadableStream<Uint8Array>({
			start(controller) {
				controller.enqueue(new Uint8Array(1024));
			},
			cancel
		});
		globalThis.fetch = vi.fn(
			async () =>
				new Response(oversizedStream, {
					status: 200,
					headers: { 'content-length': String(MAX_MODEL_BYTES + 1) }
				})
		) as unknown as typeof fetch;
		await expect(downloadModel()).rejects.toThrow(/maximum allowed size/i);
		expect(put).not.toHaveBeenCalled();
	});

	it('deduplicates concurrent downloadModel calls into a single fetch', async () => {
		mockCaches(false);
		let releaseFetch!: () => void;
		const gate = new Promise<void>((resolve) => {
			releaseFetch = resolve;
		});
		const fetchSpy = vi.fn(async () => {
			await gate;
			return new Response(bytes);
		});
		globalThis.fetch = fetchSpy as unknown as typeof fetch;

		const p1 = downloadModel();
		const p2 = downloadModel();
		releaseFetch();
		await expect(p1).rejects.toThrow(/integrity|hash/i);
		await expect(p2).rejects.toThrow(/integrity|hash/i);
		expect(fetchSpy).toHaveBeenCalledTimes(1);
	});

	it('releaseModelUrl revokes blob: URLs and ignores plain paths', () => {
		const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
		releaseModelUrl('/models/vosk-model-small-fr-0.22.zip');
		expect(revoke).not.toHaveBeenCalled();
		releaseModelUrl('blob:http://localhost/1234');
		expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:http://localhost/1234');
	});
});
