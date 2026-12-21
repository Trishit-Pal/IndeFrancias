import { describe, it, expect, vi, afterEach } from 'vitest';
import {
	encryptPayload,
	decryptPayload,
	WrongPassphraseError,
	PBKDF2_ITERATIONS,
	MIN_SYNC_PASSPHRASE_LENGTH
} from './crypto';
import { DataFileError } from '../pwa/dataFileError';

const PASSPHRASE = 'correct horse';

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

/** A v1 file exactly as the old code wrote it: no additional data, header not authenticated. */
async function legacyV1Envelope(plaintext: string, passphrase: string, iterations = 100_000) {
	const salt = crypto.getRandomValues(new Uint8Array(16));
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const material = await crypto.subtle.importKey(
		'raw',
		new TextEncoder().encode(passphrase),
		'PBKDF2',
		false,
		['deriveKey']
	);
	const key = await crypto.subtle.deriveKey(
		{ name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
		material,
		{ name: 'AES-GCM', length: 256 },
		false,
		['encrypt']
	);
	const sealed = await crypto.subtle.encrypt(
		{ name: 'AES-GCM', iv },
		key,
		new TextEncoder().encode(plaintext)
	);
	return {
		formatVersion: 1,
		kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: b64(salt) },
		iv: b64(iv),
		ciphertext: b64(new Uint8Array(sealed)),
		createdAt: '2026-01-01T00:00:00.000Z'
	};
}

async function expectNotASyncFile(promise: Promise<unknown>) {
	await expect(promise).rejects.toMatchObject({
		name: 'DataFileError',
		code: 'sync_not_a_sync_file'
	});
}

describe('sync crypto', () => {
	afterEach(() => vi.restoreAllMocks());

	it('round-trips under the right passphrase and writes a v2 envelope', async () => {
		const env = await encryptPayload('{"hello":"monde"}', PASSPHRASE);
		expect(env.formatVersion).toBe(2);
		expect(env.kdf.iterations).toBe(PBKDF2_ITERATIONS);
		expect(await decryptPayload(env, PASSPHRASE)).toBe('{"hello":"monde"}');
	});

	it('round-trips a multi-megabyte payload (chunked base64)', async () => {
		const big = 'é'.repeat(1_500_000);
		const env = await encryptPayload(big, PASSPHRASE);
		expect(await decryptPayload(env, PASSPHRASE)).toBe(big);
	});

	it('wrong passphrase throws WrongPassphraseError', async () => {
		const env = await encryptPayload('secret', 'right-passphrase');
		await expect(decryptPayload(env, 'wrong-passphrase')).rejects.toBeInstanceOf(
			WrongPassphraseError
		);
	});

	it('tampered ciphertext throws WrongPassphraseError (GCM auth)', async () => {
		const env = await encryptPayload('secret', PASSPHRASE);
		const bytes = Uint8Array.from(atob(env.ciphertext), (c) => c.charCodeAt(0));
		bytes[0] ^= 0xff;
		const tampered = { ...env, ciphertext: btoa(String.fromCharCode(...bytes)) };
		await expect(decryptPayload(tampered, PASSPHRASE)).rejects.toBeInstanceOf(WrongPassphraseError);
	});

	it('unique salt and iv per encryption', async () => {
		const a = await encryptPayload('x', PASSPHRASE);
		const b = await encryptPayload('x', PASSPHRASE);
		expect(a.kdf.salt).not.toBe(b.kdf.salt);
		expect(a.iv).not.toBe(b.iv);
		expect(a.ciphertext).not.toBe(b.ciphertext);
	});

	describe('header authentication (v2)', () => {
		it('rejects an edited createdAt even though the key and ciphertext are intact', async () => {
			const env = await encryptPayload('secret', PASSPHRASE);
			const edited = { ...env, createdAt: '2000-01-01T00:00:00.000Z' };
			await expect(decryptPayload(edited, PASSPHRASE)).rejects.toBeInstanceOf(WrongPassphraseError);
		});

		it('rejects an edited iteration count', async () => {
			const env = await encryptPayload('secret', PASSPHRASE);
			const edited = { ...env, kdf: { ...env.kdf, iterations: env.kdf.iterations + 1 } };
			await expect(decryptPayload(edited, PASSPHRASE)).rejects.toBeInstanceOf(WrongPassphraseError);
		});

		it('rejects a v2 envelope relabelled as v1 to skip the header check', async () => {
			const env = await encryptPayload('secret', PASSPHRASE);
			const downgraded = { ...env, formatVersion: 1 };
			await expect(decryptPayload(downgraded, PASSPHRASE)).rejects.toBeInstanceOf(
				WrongPassphraseError
			);
		});
	});

	describe('legacy v1 files', () => {
		it('still decrypt', async () => {
			const env = await legacyV1Envelope('{"old":"fichier"}', 'legacy-pass');
			expect(await decryptPayload(env, 'legacy-pass')).toBe('{"old":"fichier"}');
		});

		it('still decrypt under a passphrase shorter than the new minimum', async () => {
			const env = await legacyV1Envelope('court', 'pw');
			expect(await decryptPayload(env, 'pw')).toBe('court');
		});
	});

	describe('passphrase floor at the domain layer', () => {
		it.each(['', '   ', '1234567'])('encryptPayload refuses %j', async (weak) => {
			await expect(encryptPayload('secret', weak)).rejects.toMatchObject({
				name: 'DataFileError',
				code: 'sync_passphrase_too_short'
			});
		});

		it('accepts exactly the minimum length', async () => {
			const env = await encryptPayload('secret', 'a'.repeat(MIN_SYNC_PASSPHRASE_LENGTH));
			expect(env.formatVersion).toBe(2);
		});
	});

	describe('malformed envelopes are refused before any key derivation', () => {
		async function refused(mutate: (env: Awaited<ReturnType<typeof encryptPayload>>) => unknown) {
			const env = await encryptPayload('secret', PASSPHRASE);
			const derive = vi.spyOn(crypto.subtle, 'deriveKey');
			await expectNotASyncFile(decryptPayload(mutate(env), PASSPHRASE));
			expect(derive).not.toHaveBeenCalled();
		}

		it('rejects a salt that is not 16 bytes', () =>
			refused((e) => ({ ...e, kdf: { ...e.kdf, salt: b64(new Uint8Array(8)) } })));

		it('rejects an oversized salt', () =>
			refused((e) => ({ ...e, kdf: { ...e.kdf, salt: b64(new Uint8Array(100)) } })));

		it('rejects an iv that is not 12 bytes', () =>
			refused((e) => ({ ...e, iv: b64(new Uint8Array(16)) })));

		it('rejects non-base64 salt text of the right length', () =>
			refused((e) => ({ ...e, kdf: { ...e.kdf, salt: '!'.repeat(24) } })));

		it('rejects unknown top-level keys', () => refused((e) => ({ ...e, extra: true })));

		it('rejects unknown kdf keys', () => refused((e) => ({ ...e, kdf: { ...e.kdf, memory: 64 } })));

		it('rejects fewer iterations than a v2 file may carry', () =>
			refused((e) => ({ ...e, kdf: { ...e.kdf, iterations: 100_000 } })));

		it('rejects iterations below every floor', () =>
			refused((e) => ({ ...e, kdf: { ...e.kdf, iterations: 50_000 } })));

		it('rejects iterations that would pin a phone CPU', () =>
			refused((e) => ({ ...e, kdf: { ...e.kdf, iterations: 5_000_000 } })));

		it('rejects an unbounded iteration count instead of hanging', () =>
			refused((e) => ({ ...e, kdf: { ...e.kdf, iterations: 2_000_000_001 } })));

		it('rejects an invalid lower format version as not a sync file', () =>
			refused((e) => ({ ...e, formatVersion: 0 })));

		it('flags a newer format version (v3+) as backup_version_unsupported rather than not a sync file', async () => {
			const env = await encryptPayload('secret', PASSPHRASE);
			await expect(decryptPayload({ ...env, formatVersion: 3 }, PASSPHRASE)).rejects.toMatchObject({
				name: 'DataFileError',
				code: 'backup_version_unsupported'
			});
		});

		it('rejects a non-object', async () => {
			await expectNotASyncFile(decryptPayload(null, PASSPHRASE));
			await expectNotASyncFile(decryptPayload('text', PASSPHRASE));
		});
	});

	it('surfaces typed errors as DataFileError instances', async () => {
		await expect(encryptPayload('x', '')).rejects.toBeInstanceOf(DataFileError);
	});
});
