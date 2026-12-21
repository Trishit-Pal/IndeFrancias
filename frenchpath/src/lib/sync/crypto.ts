// Passphrase → AES-256-GCM envelope, WebCrypto only (no dependencies).
// ponytail: PBKDF2@600k, not Argon2 — adequate for a user-held file; swap to
// Argon2id (WASM) if the threat model ever includes captured-file bruteforce at scale.
//
// Envelope v2 binds its own header (version, KDF parameters, salt, iv, createdAt) to the
// ciphertext as GCM additional data, so editing any header field fails authentication.
// v1 files (no AAD) stay readable.
import { DataFileError } from '../pwa/dataFileError';
import { z } from 'zod';

export const PBKDF2_ITERATIONS = 600_000;

/** Single authority for the passphrase floor; the settings UI imports this too. */
export const MIN_SYNC_PASSPHRASE_LENGTH = 8;

const SALT_BYTES = 16;
const IV_BYTES = 12;
/** OWASP's PBKDF2-HMAC-SHA256 floor; v2 files never go below it. */
const V2_MIN_ITERATIONS = 600_000;
/** Upper bound for both versions, so a crafted file cannot pin a phone's CPU. */
const MAX_ITERATIONS = 1_000_000;
/** Lowest count a legacy v1 file may carry and still be read. */
const V1_MIN_ITERATIONS = 100_000;

export class WrongPassphraseError extends Error {
	constructor() {
		super('Wrong passphrase, or the file is corrupted.');
		this.name = 'WrongPassphraseError';
	}
}

const base64 = (decodedBytes: number) =>
	z
		.string()
		.length(Math.ceil(decodedBytes / 3) * 4)
		.regex(/^[A-Za-z0-9+/]*={0,2}$/);

const kdfSchema = z
	.object({
		name: z.literal('PBKDF2'),
		hash: z.literal('SHA-256'),
		iterations: z.number().int().min(V1_MIN_ITERATIONS).max(MAX_ITERATIONS),
		salt: base64(SALT_BYTES)
	})
	.strict();

const envelopeV1Schema = z
	.object({
		formatVersion: z.literal(1),
		kdf: kdfSchema,
		iv: base64(IV_BYTES),
		ciphertext: z.string().min(1),
		createdAt: z.string()
	})
	.strict();

const envelopeV2Schema = z
	.object({
		formatVersion: z.literal(2),
		kdf: kdfSchema.extend({
			iterations: z.number().int().min(V2_MIN_ITERATIONS).max(MAX_ITERATIONS)
		}),
		iv: base64(IV_BYTES),
		ciphertext: z.string().min(1),
		createdAt: z.string()
	})
	.strict();

export const encryptedEnvelopeSchema = z.discriminatedUnion('formatVersion', [
	envelopeV1Schema,
	envelopeV2Schema
]);
export type EncryptedEnvelope = z.infer<typeof encryptedEnvelopeSchema>;

const CHUNK = 0x8000;

const toB64 = (buf: ArrayBuffer | Uint8Array) => {
	const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
	// Chunked so a multi-MB export does not build the string one character at a time.
	let s = '';
	for (let i = 0; i < bytes.length; i += CHUNK) {
		s += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK) as unknown as number[]);
	}
	return btoa(s);
};
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Canonical header bytes bound as GCM additional data. Field order is part of the format. */
function headerAad(env: Omit<EncryptedEnvelope, 'ciphertext'>): Uint8Array {
	return new TextEncoder().encode(
		JSON.stringify([
			env.formatVersion,
			env.kdf.name,
			env.kdf.hash,
			env.kdf.iterations,
			env.kdf.salt,
			env.iv,
			env.createdAt
		])
	);
}

/** Throws unless `passphrase` is long enough to be worth deriving a key from. */
export function assertPassphraseStrength(passphrase: string): void {
	if (passphrase.trim().length === 0 || passphrase.length < MIN_SYNC_PASSPHRASE_LENGTH) {
		throw new DataFileError(
			'sync_passphrase_too_short',
			`Passphrase must be at least ${MIN_SYNC_PASSPHRASE_LENGTH} characters.`
		);
	}
}

async function deriveKey(passphrase: string, salt: Uint8Array, iterations: number) {
	const material = await crypto.subtle.importKey(
		'raw',
		new TextEncoder().encode(passphrase),
		'PBKDF2',
		false,
		['deriveKey']
	);
	return crypto.subtle.deriveKey(
		{ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
		material,
		{ name: 'AES-GCM', length: 256 },
		false,
		['encrypt', 'decrypt']
	);
}

export async function encryptPayload(
	plaintext: string,
	passphrase: string
): Promise<EncryptedEnvelope> {
	assertPassphraseStrength(passphrase);
	const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
	const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
	const header = {
		formatVersion: 2 as const,
		kdf: {
			name: 'PBKDF2' as const,
			hash: 'SHA-256' as const,
			iterations: PBKDF2_ITERATIONS,
			salt: toB64(salt)
		},
		iv: toB64(iv),
		createdAt: new Date().toISOString()
	};
	const key = await deriveKey(passphrase, salt, PBKDF2_ITERATIONS);
	const ciphertext = await crypto.subtle.encrypt(
		{
			name: 'AES-GCM',
			iv: iv as BufferSource,
			additionalData: headerAad(header) as BufferSource
		},
		key,
		new TextEncoder().encode(plaintext)
	);
	return { ...header, ciphertext: toB64(ciphertext) };
}

const MAX_SUPPORTED_ENVELOPE_VERSION = 2;

function isNewerEnvelopeVersion(env: unknown): boolean {
	if (typeof env !== 'object' || env === null || Array.isArray(env)) return false;
	const v = (env as { formatVersion?: unknown }).formatVersion;
	return typeof v === 'number' && Number.isInteger(v) && v > MAX_SUPPORTED_ENVELOPE_VERSION;
}

/** Decrypts any readable envelope. Deliberately accepts any passphrase length so v1 files stay openable. */
export async function decryptPayload(env: unknown, passphrase: string): Promise<string> {
	if (isNewerEnvelopeVersion(env)) {
		throw new DataFileError(
			'backup_version_unsupported',
			'This sync file was created by a newer version of FrenchPath.'
		);
	}
	// Shape, exact salt/iv lengths and iteration bounds are all checked here, before any KDF work.
	const parsed = encryptedEnvelopeSchema.safeParse(env);
	if (!parsed.success)
		throw new DataFileError('sync_not_a_sync_file', 'Not a FrenchPath sync file.');
	const data = parsed.data;
	try {
		const key = await deriveKey(passphrase, fromB64(data.kdf.salt), data.kdf.iterations);
		const params: AesGcmParams = { name: 'AES-GCM', iv: fromB64(data.iv) as BufferSource };
		if (data.formatVersion === 2) params.additionalData = headerAad(data) as BufferSource;
		const plain = await crypto.subtle.decrypt(
			params,
			key,
			fromB64(data.ciphertext) as BufferSource
		);
		return new TextDecoder().decode(plain);
	} catch {
		throw new WrongPassphraseError();
	}
}
