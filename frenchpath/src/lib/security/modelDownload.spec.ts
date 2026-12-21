import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
	downloadCapped,
	readCapped,
	MAX_MODEL_BYTES
} from '../../../scripts/lib/modelDownload.mjs';

const ROOT = resolve(import.meta.dirname, '../../..');

/** A Response whose url property reports where redirects "landed". */
function responseAt(url: string, body: BodyInit | null, init?: ResponseInit): Response {
	const res = new Response(body, init);
	Object.defineProperty(res, 'url', { value: url });
	return res;
}

const asFetch = (res: Response) => vi.fn(async () => res) as unknown as typeof fetch;

describe('build-time model download', () => {
	it('returns the bytes of a small https response', async () => {
		const bytes = await downloadCapped('https://example.test/m.zip', {
			fetchImpl: asFetch(responseAt('https://example.test/m.zip', 'model-bytes'))
		});
		expect(bytes.toString()).toBe('model-bytes');
	});

	it('refuses a download that redirected to plain http', async () => {
		await expect(
			downloadCapped('https://example.test/m.zip', {
				fetchImpl: asFetch(responseAt('http://evil.test/m.zip', 'x'))
			})
		).rejects.toThrow(/not https/);
	});

	it('refuses a non-2xx response', async () => {
		await expect(
			downloadCapped('https://example.test/m.zip', {
				fetchImpl: asFetch(responseAt('https://example.test/m.zip', 'no', { status: 503 }))
			})
		).rejects.toThrow(/HTTP 503/);
	});

	it('passes a timeout signal to fetch', async () => {
		const fetchImpl = asFetch(responseAt('https://example.test/m.zip', 'ok'));
		await downloadCapped('https://example.test/m.zip', { fetchImpl, timeoutMs: 5_000 });
		const init = vi.mocked(fetchImpl).mock.calls[0]![1] as RequestInit;
		expect(init.signal).toBeInstanceOf(AbortSignal);
	});

	it('refuses a declared length over the cap without reading the body', async () => {
		const cancel = vi.fn();
		const body = new ReadableStream<Uint8Array>({ cancel });
		const res = responseAt('https://example.test/m.zip', body, {
			headers: { 'content-length': '2000' }
		});
		await expect(readCapped(res, 1000)).rejects.toThrow(/declared 2000/);
		expect(cancel).toHaveBeenCalled();
	});

	it('stops a stream that outgrows the cap and discards what it read', async () => {
		const cancel = vi.fn();
		let sent = 0;
		const body = new ReadableStream<Uint8Array>({
			pull(controller) {
				controller.enqueue(new Uint8Array(400));
				sent += 400;
			},
			cancel
		});
		const res = responseAt('https://example.test/m.zip', body);
		await expect(readCapped(res, 1000)).rejects.toThrow(/exceeded 1000/);
		expect(cancel).toHaveBeenCalled();
		expect(sent).toBeLessThan(2000);
	});

	it('uses a 60 MB ceiling', () => {
		expect(MAX_MODEL_BYTES).toBe(60 * 1024 * 1024);
	});

	it('the fetch script no longer accepts a placeholder hash', () => {
		const script = readFileSync(resolve(ROOT, 'scripts/fetch-vosk-model.mjs'), 'utf8');
		expect(script).not.toContain('FILL_ME_IN');
		expect(script).toMatch(/\[a-f0-9\]\{64\}/);
		const manifest = readFileSync(resolve(ROOT, 'src/lib/speech/modelManifest.ts'), 'utf8');
		expect(manifest).toMatch(/MODEL_SHA256 =\s*'[a-f0-9]{64}'/);
	});
});
