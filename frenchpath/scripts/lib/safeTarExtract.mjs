// Minimal, zero-dependency, traversal-proof ustar .tar.gz extractor for the
// pinned studio audio archive. Rejects symlinks, nested paths, and any filename
// outside /^[fm]_[a-f0-9]{16}\.mp3$/.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';

const MAX_EXTRACTED_BYTES = 100 * 1024 * 1024;
const SAFE_AUDIO_FILENAME = /^[fm]_[a-f0-9]{16}\.mp3$/;

/**
 * @param {Buffer} buf
 * @param {number} start
 * @param {number} length
 * @returns {string}
 */
function readString(buf, start, length) {
	const slice = buf.subarray(start, start + length);
	const zero = slice.indexOf(0);
	return slice.subarray(0, zero === -1 ? slice.length : zero).toString('utf8');
}

/**
 * @param {Buffer} buf
 * @param {number} start
 * @param {number} length
 * @returns {number}
 */
function parseOctal(buf, start, length) {
	const raw = readString(buf, start, length).trim();
	if (!raw) return 0;
	const value = Number.parseInt(raw, 8);
	if (!Number.isFinite(value) || value < 0) {
		throw new Error(`Invalid tar octal field: "${raw}"`);
	}
	return value;
}

/**
 * Unpacks a verified .tar.gz audio archive into `destDir`, rejecting every entry
 * that is not a flat, content-addressed MP3 clip.
 * @param {Buffer} gzipBytes
 * @param {string} destDir
 * @returns {Promise<number>} count of MP3 files written
 */
export async function extractSafeAudioTarGz(gzipBytes, destDir) {
	const tar = gunzipSync(gzipBytes, { maxOutputLength: MAX_EXTRACTED_BYTES });
	await mkdir(destDir, { recursive: true });

	let offset = 0;
	let written = 0;
	let totalBytes = 0;

	while (offset + 512 <= tar.length) {
		const header = tar.subarray(offset, offset + 512);
		// Two consecutive zero blocks mark end-of-archive.
		if (header.every((b) => b === 0)) break;

		const rawName = readString(header, 0, 100);
		const prefix = readString(header, 345, 155);
		const fullName = prefix ? `${prefix}/${rawName}` : rawName;
		const size = parseOctal(header, 124, 12);
		const typeFlag = String.fromCharCode(header[156] || 0);
		const dataStart = offset + 512;
		const dataEnd = dataStart + size;
		const nextOffset = dataStart + Math.ceil(size / 512) * 512;

		if (dataEnd > tar.length) {
			throw new Error(`Truncated tar entry "${fullName}"`);
		}

		// Allow root directory entries ('./' or '.'), reject symlinks/devices/etc.
		if (typeFlag === '5') {
			offset = nextOffset;
			continue;
		}
		if (typeFlag !== '0' && typeFlag !== '\0') {
			throw new Error(`Refusing non-regular tar entry "${fullName}" (type "${typeFlag}")`);
		}

		const normalized = fullName.replace(/^\.\//, '');
		if (!SAFE_AUDIO_FILENAME.test(normalized)) {
			throw new Error(`Refusing unexpected tar entry path "${fullName}"`);
		}

		totalBytes += size;
		if (totalBytes > MAX_EXTRACTED_BYTES) {
			throw new Error(`Extracted audio exceeds ceiling (${MAX_EXTRACTED_BYTES} bytes)`);
		}

		await writeFile(path.join(destDir, normalized), tar.subarray(dataStart, dataEnd));
		written += 1;
		offset = nextOffset;
	}

	return written;
}
