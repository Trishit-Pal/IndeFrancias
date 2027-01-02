import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
	AUDIO_PACK_BANDS,
	SETTINGS_PREVIEW_TEXT,
	clipIdForText,
	getBandClipUrls,
	loadAudioManifest,
	normalizeAudioText,
	parseStudioVoice,
	resolveStudioClipUrl,
	sha256Hex16
} from './audioManifest';

describe('audioManifest', () => {
	it('matches Node crypto SHA-256 bit-for-bit across ASCII and accented French', () => {
		const samples = [
			'Bonjour',
			'Ça va bien, merci.',
			SETTINGS_PREVIEW_TEXT,
			"L'aéroport de Lyon-Saint-Exupéry est très grand — où est la sortie ?"
		];
		for (const sample of samples) {
			const norm = normalizeAudioText(sample);
			const expected = createHash('sha256').update(norm, 'utf8').digest('hex').slice(0, 16);
			expect(sha256Hex16(norm)).toBe(expected);
			expect(clipIdForText(`  ${sample}  `)).toBe(expected);
		}
	});

	it('resolves studio voice URIs while passing explicit OS voices through as null', () => {
		expect(parseStudioVoice(null)).toBe('f');
		expect(parseStudioVoice('')).toBe('f');
		expect(parseStudioVoice('studio:f')).toBe('f');
		expect(parseStudioVoice('studio:m')).toBe('m');
		expect(parseStudioVoice('Google français')).toBeNull();
	});

	it('loads the generated curriculum audio manifest with all 6 CEFR/exam bands populated', async () => {
		const manifest = await loadAudioManifest();
		expect(manifest.version).toBe(1);
		expect(Object.keys(manifest.clips).length).toBeGreaterThan(1500);

		for (const band of AUDIO_PACK_BANDS) {
			expect(manifest.packs[band].count).toBeGreaterThan(0);
			expect(manifest.packs[band].bytesF).toBeGreaterThan(0);
			expect(manifest.packs[band].bytesM).toBeGreaterThan(0);
		}

		const previewUrl = await resolveStudioClipUrl(SETTINGS_PREVIEW_TEXT, 'f');
		expect(previewUrl).toMatch(/^\/audio\/f_[a-f0-9]{16}\.mp3$/);

		const a1Urls = await getBandClipUrls('A1', 'f');
		expect(a1Urls.length).toBe(manifest.packs.A1.count);
	});
});
