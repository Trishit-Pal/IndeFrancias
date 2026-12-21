// Bounded, https-only download used by the build-time model fetch (invariant 2).
// Kept free of side effects so src/lib/security/modelDownload.spec.ts can exercise it.

/** The model is ~39 MB; a stream past this is not the model and must not exhaust the build host. */
export const MAX_MODEL_BYTES = 60 * 1024 * 1024;
export const DOWNLOAD_TIMEOUT_MS = 120_000;

/**
 * Streams a response into memory, aborting the moment it passes `maxBytes`.
 * @param {Response} res
 * @param {number} [maxBytes]
 * @returns {Promise<Buffer>}
 */
export async function readCapped(res, maxBytes = MAX_MODEL_BYTES) {
	const declared = Number(res.headers.get('content-length')) || 0;
	if (declared > maxBytes) {
		await res.body?.cancel().catch(() => {});
		throw new Error(
			`Model download refused: server declared ${declared} bytes (limit ${maxBytes}).`
		);
	}
	if (!res.body) throw new Error('Model download failed: empty response body.');
	/** @type {Uint8Array[]} */
	const chunks = [];
	let received = 0;
	const reader = res.body.getReader();
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		received += value.byteLength;
		if (received > maxBytes) {
			await reader.cancel().catch(() => {});
			throw new Error(`Model download refused: stream exceeded ${maxBytes} bytes.`);
		}
		chunks.push(value);
	}
	return Buffer.concat(chunks);
}

/**
 * Fetches `url` with a timeout, requires the post-redirect URL to be https, and caps the size.
 * @param {string} url
 * @param {{ fetchImpl?: typeof fetch, maxBytes?: number, timeoutMs?: number }} [options]
 * @returns {Promise<Buffer>}
 */
export async function downloadCapped(url, options = {}) {
	const {
		fetchImpl = fetch,
		maxBytes = MAX_MODEL_BYTES,
		timeoutMs = DOWNLOAD_TIMEOUT_MS
	} = options;
	const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
	if (!res.ok) throw new Error(`Model download failed: HTTP ${res.status}`);
	// fetch follows redirects; a hop to plain http would let a network attacker swap the bytes.
	if (!res.url.startsWith('https://')) {
		await res.body?.cancel().catch(() => {});
		throw new Error(`Model download refused: final URL is not https (${res.url}).`);
	}
	return readCapped(res, maxBytes);
}
