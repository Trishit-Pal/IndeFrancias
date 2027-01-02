// frenchpath/scripts/fetch-audio-pack.mjs
// Build-time only (invariant 2): downloads the SHA-256-pinned studio French
// audio archive into static/audio/ (gitignored). Verifies SHA-256 before
// unpacking; refuses any hash mismatch or unexpected tar entry.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { downloadCapped } from './lib/modelDownload.mjs';
import { extractSafeAudioTarGz } from './lib/safeTarExtract.mjs';

const MAX_AUDIO_ARCHIVE_BYTES = 80 * 1024 * 1024;
const DEST_DIR = path.resolve('static/audio');
const STAMP_FILE = path.join(DEST_DIR, '.pack-sha256');

const manifestSrc = await readFile('src/lib/audio/audioManifest.ts', 'utf8');
const AUDIO_PACK_URL = manifestSrc.match(/AUDIO_PACK_URL\s*=\s*'([^']+)'/)?.[1];
const AUDIO_PACK_SHA256 = manifestSrc.match(/AUDIO_PACK_SHA256\s*=\s*'([a-f0-9]{64})'/)?.[1];

if (!AUDIO_PACK_URL || !AUDIO_PACK_SHA256) {
	throw new Error(
		'audioManifest.ts must define AUDIO_PACK_URL and a 64-char hex AUDIO_PACK_SHA256'
	);
}

const existingStamp = await readFile(STAMP_FILE, 'utf8').catch(() => '');
if (existingStamp.trim() === AUDIO_PACK_SHA256) {
	console.error(`Audio pack OK (cached) at ${DEST_DIR}`);
	process.exit(0);
}

console.error(`Downloading ${AUDIO_PACK_URL} ...`);
const bytes = await downloadCapped(AUDIO_PACK_URL, {
	maxBytes: MAX_AUDIO_ARCHIVE_BYTES,
	timeoutMs: 180_000
});

const hash = createHash('sha256').update(bytes).digest('hex');
if (hash !== AUDIO_PACK_SHA256) {
	throw new Error(`Audio pack hash mismatch: pinned ${AUDIO_PACK_SHA256}, got ${hash}. Refusing.`);
}

await rm(DEST_DIR, { recursive: true, force: true });
await mkdir(DEST_DIR, { recursive: true });
const count = await extractSafeAudioTarGz(bytes, DEST_DIR);
await writeFile(STAMP_FILE, `${hash}\n`, 'utf8');

console.error(`Audio pack OK: unpacked ${count} clips into ${DEST_DIR}`);
