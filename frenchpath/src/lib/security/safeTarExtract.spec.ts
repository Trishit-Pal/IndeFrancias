import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { extractSafeAudioTarGz } from '../../../scripts/lib/safeTarExtract.mjs';

function makeTarEntry(name: string, content: Buffer, typeFlag = '0'): Buffer {
	const header = Buffer.alloc(512, 0);
	header.write(name, 0, Math.min(name.length, 100), 'utf8');
	header.write('0000644\0', 100, 8, 'ascii');
	header.write('0000000\0', 108, 8, 'ascii');
	header.write('0000000\0', 116, 8, 'ascii');
	header.write(`${content.length.toString(8).padStart(11, '0')}\0`, 124, 12, 'ascii');
	header.write('00000000000\0', 136, 12, 'ascii');
	header.write('        ', 148, 8, 'ascii');
	header.write(typeFlag, 156, 1, 'ascii');
	header.write('ustar\0', 257, 6, 'ascii');
	header.write('00', 263, 2, 'ascii');

	const checksum = header.reduce((sum, byte) => sum + byte, 0);
	header.write(`${checksum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'ascii');

	const paddedLen = Math.ceil(content.length / 512) * 512;
	const body = Buffer.alloc(paddedLen, 0);
	content.copy(body);
	return Buffer.concat([header, body]);
}

function packTarGz(entries: Buffer[]): Buffer {
	return gzipSync(Buffer.concat([...entries, Buffer.alloc(1024, 0)]));
}

const tempDirs: string[] = [];

afterEach(() => {
	while (tempDirs.length > 0) {
		rmSync(tempDirs.pop()!, { recursive: true, force: true });
	}
});

describe('extractSafeAudioTarGz', () => {
	it('extracts valid content-addressed studio MP3 files cleanly', async () => {
		const dir = mkdtempSync(path.join(os.tmpdir(), 'fp-audio-test-'));
		tempDirs.push(dir);
		const payload = Buffer.from([0xff, 0xfb, 0x90, 0x00]);
		const archive = packTarGz([makeTarEntry('./f_0123456789abcdef.mp3', payload)]);

		const count = await extractSafeAudioTarGz(archive, dir);
		expect(count).toBe(1);
		expect(readFileSync(path.join(dir, 'f_0123456789abcdef.mp3'))).toEqual(payload);
	});

	it('refuses path traversal, nested folders, non-mp3 files, and symlinks', async () => {
		const dir = mkdtempSync(path.join(os.tmpdir(), 'fp-audio-test-'));
		tempDirs.push(dir);

		const traversal = packTarGz([makeTarEntry('../f_0123456789abcdef.mp3', Buffer.from('x'))]);
		await expect(extractSafeAudioTarGz(traversal, dir)).rejects.toThrow(/unexpected tar entry/i);

		const scriptFile = packTarGz([makeTarEntry('evil.js', Buffer.from('alert(1)'))]);
		await expect(extractSafeAudioTarGz(scriptFile, dir)).rejects.toThrow(/unexpected tar entry/i);

		const symlink = packTarGz([makeTarEntry('f_0123456789abcdef.mp3', Buffer.alloc(0), '2')]);
		await expect(extractSafeAudioTarGz(symlink, dir)).rejects.toThrow(/non-regular tar entry/i);
	});
});
