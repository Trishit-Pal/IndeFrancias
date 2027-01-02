import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	configureTts,
	getDefaultFrenchVoiceUri,
	isFrenchVoice,
	listFrenchVoices,
	resolveFrenchVoice,
	speakFrench,
	stopSpeaking
} from './tts';
import { loadAudioManifest, resolveStudioClipUrl, SETTINGS_PREVIEW_TEXT } from './audioManifest';
import { AUDIO_PACK_CACHE_NAME } from './audioSource';

function mockVoice(
	name: string,
	lang: string,
	voiceURI: string,
	localService = true
): SpeechSynthesisVoice {
	return { name, lang, voiceURI, localService } as SpeechSynthesisVoice;
}

afterEach(() => {
	stopSpeaking();
	configureTts(null, 1);
	vi.unstubAllGlobals();
});

describe('tts voice selection', () => {
	const voices = [
		mockVoice('Google US English', 'en-US', 'en-us'),
		mockVoice('Google français', 'fr-FR', 'fr-fr-1'),
		mockVoice('Microsoft Julie', 'fr-FR', 'fr-fr-2', false),
		mockVoice('Google français (Canada)', 'fr-CA', 'fr-ca-1')
	];

	it('filters French voices only', () => {
		expect(listFrenchVoices(voices)).toHaveLength(3);
		expect(listFrenchVoices(voices).every(isFrenchVoice)).toBe(true);
	});

	it('prefers fr-FR over fr-CA', () => {
		const sorted = listFrenchVoices(voices);
		expect(sorted[0]?.lang).toMatch(/^fr-FR/i);
	});

	it('returns default fr voice URI', () => {
		expect(getDefaultFrenchVoiceUri(voices)).toBe('fr-fr-1');
	});

	it('resolves by URI and rejects English', () => {
		expect(resolveFrenchVoice('fr-ca-1', voices)?.voiceURI).toBe('fr-ca-1');
		expect(resolveFrenchVoice('en-us', voices)?.voiceURI).toBe('fr-fr-1');
	});

	it('falls back to first French voice when URI unknown', () => {
		expect(resolveFrenchVoice(null, voices)?.voiceURI).toBe('fr-fr-1');
	});
});

describe('studio audio playback and fallback', () => {
	it('plays pre-generated studio MP3 clips at configured playbackRate and suppresses onEnd on stop', async () => {
		await loadAudioManifest();
		configureTts('studio:m', 1.15);

		const created: {
			src: string;
			playbackRate: number;
			paused: boolean;
			onended: (() => void) | null;
			onerror: (() => void) | null;
			play: ReturnType<typeof vi.fn>;
			pause: ReturnType<typeof vi.fn>;
		}[] = [];

		class FakeAudio {
			src: string;
			playbackRate = 1;
			currentTime = 0;
			paused = false;
			onended: (() => void) | null = null;
			onerror: (() => void) | null = null;
			play = vi.fn(() => Promise.resolve());
			pause = vi.fn(() => {
				this.paused = true;
			});
			constructor(src: string) {
				this.src = src;
				created.push(this);
			}
		}

		vi.stubGlobal('Audio', FakeAudio);

		const onEnd = vi.fn();
		speakFrench(SETTINGS_PREVIEW_TEXT, { onEnd });
		expect(created).toHaveLength(1);
		expect(created[0]?.src).toMatch(/^\/audio\/m_[a-f0-9]{16}\.mp3$/);
		expect(created[0]?.playbackRate).toBe(1.15);

		created[0]?.onended?.();
		expect(onEnd).toHaveBeenCalledOnce();

		// Stopping mid-clip must pause without invoking onEnd.
		const onEndCanceled = vi.fn();
		speakFrench(SETTINGS_PREVIEW_TEXT, { onEnd: onEndCanceled });
		stopSpeaking();
		expect(created[1]?.paused).toBe(true);
		expect(created[1]?.onended).toBeNull();
		expect(onEndCanceled).not.toHaveBeenCalled();
	});

	it('falls back transparently to OS speechSynthesis when studio clip playback fails', async () => {
		await loadAudioManifest();
		configureTts('studio:f', 1);

		const speak = vi.fn();
		const cancel = vi.fn();
		vi.stubGlobal('window', {
			speechSynthesis: {
				getVoices: () => [mockVoice('Google français', 'fr-FR', 'fr-fr-1')],
				speak,
				cancel,
				addEventListener: () => {},
				removeEventListener: () => {}
			}
		});
		vi.stubGlobal(
			'SpeechSynthesisUtterance',
			class FakeUtterance {
				text: string;
				lang = '';
				rate = 1;
				voice: unknown = null;
				constructor(t: string) {
					this.text = t;
				}
			}
		);
		vi.stubGlobal(
			'Audio',
			class FailingAudio {
				playbackRate = 1;
				onended: (() => void) | null = null;
				onerror: (() => void) | null = null;
				pause = vi.fn();
				play = vi.fn(() => Promise.reject(new Error('offline uncached')));
			}
		);

		speakFrench(SETTINGS_PREVIEW_TEXT);
		await new Promise((r) => setTimeout(r, 10));
		expect(speak).toHaveBeenCalledOnce();
	});

	it('plays from Cache Storage via blob URL and revokes it when network Audio fails pre-SW-claim', async () => {
		await loadAudioManifest();
		configureTts('studio:f', 1);
		const clipUrl = (await resolveStudioClipUrl(SETTINGS_PREVIEW_TEXT, 'f'))!;

		const store = new Map<string, Response>([
			[
				clipUrl,
				new Response(new Uint8Array([0xff, 0xfb, 0x90, 0x64]), {
					status: 200,
					headers: { 'content-type': 'audio/mpeg' }
				})
			]
		]);
		vi.stubGlobal('caches', {
			open: async (name: string) => ({
				match: async (url: string) => (name === AUDIO_PACK_CACHE_NAME ? store.get(url) : undefined)
			})
		});

		const createdUrls: string[] = [];
		const revokedUrls: string[] = [];
		let blobCounter = 0;
		const origCreateObjectURL = URL.createObjectURL;
		const origRevokeObjectURL = URL.revokeObjectURL;
		URL.createObjectURL = vi.fn(() => {
			const u = `blob:https://frenchpath.vercel.app/clip-${++blobCounter}`;
			createdUrls.push(u);
			return u;
		});
		URL.revokeObjectURL = vi.fn((u: string) => {
			revokedUrls.push(u);
		});

		const instances: {
			src: string;
			onended: (() => void) | null;
			onerror: (() => void) | null;
		}[] = [];

		vi.stubGlobal(
			'Audio',
			class PreSwClaimAudio {
				src: string;
				playbackRate = 1;
				currentTime = 0;
				onended: (() => void) | null = null;
				onerror: (() => void) | null = null;
				pause = vi.fn();
				play = vi.fn(() => {
					if (this.src.startsWith('/audio/')) {
						return Promise.reject(new Error('offline without SW claim'));
					}
					return Promise.resolve();
				});
				constructor(src: string) {
					this.src = src;
					instances.push(this);
				}
			}
		);

		try {
			const onEnd = vi.fn();
			speakFrench(SETTINGS_PREVIEW_TEXT, { onEnd });
			await vi.waitFor(() => {
				expect(instances).toHaveLength(2);
			});
			expect(instances[0]?.src).toBe(clipUrl);
			expect(instances[1]?.src).toBe(createdUrls[0]);

			instances[1]?.onended?.();
			expect(onEnd).toHaveBeenCalledOnce();
			expect(revokedUrls).toEqual([createdUrls[0]]);

			// Stopping mid-playback must also revoke the active blob URL.
			speakFrench(SETTINGS_PREVIEW_TEXT);
			await vi.waitFor(() => {
				expect(instances).toHaveLength(4);
			});
			stopSpeaking();
			expect(revokedUrls).toEqual([createdUrls[0], createdUrls[1]]);
		} finally {
			URL.createObjectURL = origCreateObjectURL;
			URL.revokeObjectURL = origRevokeObjectURL;
		}
	});
});
