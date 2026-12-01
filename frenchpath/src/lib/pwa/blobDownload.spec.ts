import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BLOB_URL_REVOKE_DELAY_MS, saveJsonDownload } from './blobDownload';

describe('saveJsonDownload', () => {
	const revoked: string[] = [];
	const pageHideListeners = new Set<(event: Event) => void>();
	let created: Blob | undefined;
	const anchor = {
		href: '',
		download: '',
		click: vi.fn()
	};

	beforeEach(() => {
		revoked.length = 0;
		pageHideListeners.clear();
		created = undefined;
		anchor.href = '';
		anchor.download = '';
		anchor.click.mockClear();
		vi.useFakeTimers();
		vi.stubGlobal('document', {
			createElement(tag: string) {
				if (tag !== 'a') throw new Error(`unexpected element ${tag}`);
				return anchor;
			}
		});
		vi.stubGlobal('URL', {
			createObjectURL(blob: Blob) {
				created = blob;
				return 'blob:test';
			},
			revokeObjectURL(url: string) {
				revoked.push(url);
			}
		});
		vi.stubGlobal('window', {
			addEventListener(type: string, fn: (event: Event) => void) {
				if (type !== 'pagehide') throw new Error(`unexpected event ${type}`);
				pageHideListeners.add(fn);
			},
			removeEventListener(type: string, fn: (event: Event) => void) {
				if (type === 'pagehide') pageHideListeners.delete(fn);
			},
			dispatchEvent(event: Event) {
				if (event.type === 'pagehide') {
					for (const fn of [...pageHideListeners]) fn(event);
				}
				return true;
			}
		});
	});

	afterEach(() => {
		vi.clearAllTimers();
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('revokes an ordinary export after the delay and ignores pagehide', () => {
		saveJsonDownload('{}', 'frenchpath-backup-2026-12-01.json', false);
		expect(anchor.click).toHaveBeenCalledOnce();
		expect(anchor.href).toBe('blob:test');
		expect(anchor.download).toBe('frenchpath-backup-2026-12-01.json');
		expect(created?.type).toBe('application/json');
		expect(pageHideListeners.size).toBe(0);
		expect(revoked).toEqual([]);
		window.dispatchEvent(new Event('pagehide'));
		expect(revoked).toEqual([]);
		vi.advanceTimersByTime(BLOB_URL_REVOKE_DELAY_MS);
		expect(revoked).toEqual(['blob:test']);
	});

	it('holds a safety copy until pagehide and does not revoke it on the timer', () => {
		saveJsonDownload('{}', 'frenchpath-backup-2026-12-01.json', true);
		vi.advanceTimersByTime(BLOB_URL_REVOKE_DELAY_MS);
		expect(revoked).toEqual([]);
		window.dispatchEvent(new Event('pagehide'));
		expect(revoked).toEqual(['blob:test']);
		window.dispatchEvent(new Event('pagehide'));
		expect(revoked).toEqual(['blob:test']);
		expect(pageHideListeners.size).toBe(0);
	});
});
