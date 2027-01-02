import { afterEach, describe, expect, it, vi } from 'vitest';
import { shareOrDownloadWebFile } from './backup';

function stubDownloadDom() {
	const click = vi.fn();
	const createElement = vi.fn(() => ({ href: '', download: '', click }));
	const createObjectURL = vi.fn(() => 'blob:mock-backup');
	const revokeObjectURL = vi.fn();
	vi.stubGlobal('document', { createElement });
	vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
	return { click, createElement, createObjectURL, revokeObjectURL };
}

afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('shareOrDownloadWebFile', () => {
	it('uses navigator.share when file sharing is supported', async () => {
		const dom = stubDownloadDom();
		const share = vi.fn(async () => {});
		const canShare = vi.fn(() => true);
		vi.stubGlobal('navigator', { share, canShare });

		const result = await shareOrDownloadWebFile('{"ok":true}', 'frenchpath-backup.json');
		expect(result).toBe('shared');
		expect(canShare).toHaveBeenCalledOnce();
		expect(share).toHaveBeenCalledOnce();
		expect(dom.click).not.toHaveBeenCalled();
	});

	it('returns cancelled without falling back when the user dismisses the share sheet', async () => {
		const dom = stubDownloadDom();
		const abortErr = new Error('User cancelled');
		abortErr.name = 'AbortError';
		vi.stubGlobal('navigator', {
			canShare: () => true,
			share: vi.fn(async () => {
				throw abortErr;
			})
		});

		const result = await shareOrDownloadWebFile('{"ok":true}', 'frenchpath-backup.json');
		expect(result).toBe('cancelled');
		expect(dom.click).not.toHaveBeenCalled();
	});

	it('falls back to a browser download when share throws a non-abort error', async () => {
		const dom = stubDownloadDom();
		vi.stubGlobal('navigator', {
			canShare: () => true,
			share: vi.fn(async () => {
				throw new Error('NotAllowedError');
			})
		});

		const result = await shareOrDownloadWebFile('{"ok":true}', 'frenchpath-backup.json');
		expect(result).toBe('downloaded');
		expect(dom.click).toHaveBeenCalledOnce();
	});

	it('downloads directly when Web Share file sharing is unavailable', async () => {
		const dom = stubDownloadDom();
		vi.stubGlobal('navigator', { canShare: () => false, share: vi.fn() });

		const result = await shareOrDownloadWebFile('{"ok":true}', 'frenchpath-sync.fpsync');
		expect(result).toBe('downloaded');
		expect(dom.click).toHaveBeenCalledOnce();
		expect(dom.createObjectURL).toHaveBeenCalledOnce();
	});
});
