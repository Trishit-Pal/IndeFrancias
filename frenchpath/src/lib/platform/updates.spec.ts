import { describe, it, expect, vi, afterEach } from 'vitest';
import { compareVersions, checkForUpdate, UpdateCheckError, RELEASES_URL } from './updates';

describe('compareVersions', () => {
	it('compares numerically, not lexicographically (1.2.0 vs 1.10.0)', () => {
		expect(compareVersions('1.2.0', '1.10.0')).toBe(-1);
	});

	it('tolerates a leading v prefix and treats it as equal-format', () => {
		expect(compareVersions('v2.0.0', '2.0.0')).toBe(0);
	});

	it('returns 1 when the first version is newer', () => {
		expect(compareVersions('0.0.2', '0.0.1')).toBe(1);
	});

	it('compares SemVer 2.0.0 prerelease, rc, GA, and patch versions accurately', () => {
		expect(compareVersions('1.0.0-beta.2', '1.0.0-beta.2')).toBe(0);
		expect(compareVersions('1.0.0-beta.3', '1.0.0-beta.2')).toBe(1);
		expect(compareVersions('1.0.0-beta.2', '1.0.0-beta.3')).toBe(-1);
		expect(compareVersions('1.0.0-beta.10', '1.0.0-beta.2')).toBe(1);
		expect(compareVersions('1.0.0-rc.1', '1.0.0-beta.2')).toBe(1);
		expect(compareVersions('1.0.0-alpha.1', '1.0.0-alpha')).toBe(1);
		expect(compareVersions('1.0.0-1', '1.0.0-alpha')).toBe(-1);
		expect(compareVersions('1.0.0', '1.0.0-beta.2')).toBe(1);
		expect(compareVersions('1.0.0-beta.2', '1.0.0')).toBe(-1);
		expect(compareVersions('1.0.1', '1.0.0-beta.2')).toBe(1);
		expect(compareVersions('1.0.0+build.1', '1.0.0+build.2')).toBe(0);
		expect(compareVersions('v1.0.0-rc.1', '1.0.0-beta.9')).toBe(1);
	});
});

describe('checkForUpdate', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('defaults to a relative same-origin fetch with no-store, no baseUrl needed', async () => {
		const fetchMock = vi.fn().mockResolvedValue({
			ok: true,
			status: 200,
			json: async () => ({ version: '1.0.0' })
		});
		vi.stubGlobal('fetch', fetchMock);
		await checkForUpdate('1.0.0');
		expect(fetchMock).toHaveBeenCalledWith('/version.json', { cache: 'no-store' });
	});

	it('passes cache: no-store even with an explicit baseUrl', async () => {
		const fetchMock = vi.fn().mockResolvedValue({
			ok: true,
			status: 200,
			json: async () => ({ version: '1.0.0' })
		});
		vi.stubGlobal('fetch', fetchMock);
		await checkForUpdate('1.0.0', 'https://example.com');
		expect(fetchMock).toHaveBeenCalledWith('https://example.com/version.json', {
			cache: 'no-store'
		});
	});

	it('returns UpdateInfo when the fetched version is newer', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue({
				ok: true,
				status: 200,
				json: async () => ({ version: '2.0.0' })
			})
		);
		const result = await checkForUpdate('1.0.0', 'https://example.com');
		expect(result).toEqual({ version: '2.0.0', downloadUrl: RELEASES_URL });
	});

	it('returns null when the fetched version is the same', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue({
				ok: true,
				status: 200,
				json: async () => ({ version: '1.0.0' })
			})
		);
		const result = await checkForUpdate('1.0.0', 'https://example.com');
		expect(result).toBeNull();
	});

	it('returns null when the fetched version is older', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue({
				ok: true,
				status: 200,
				json: async () => ({ version: '0.9.0' })
			})
		);
		const result = await checkForUpdate('1.0.0', 'https://example.com');
		expect(result).toBeNull();
	});

	it('detects beta -> next beta and beta -> GA updates from 1.0.0-beta.2', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue({
				ok: true,
				status: 200,
				json: async () => ({ version: '1.0.0-beta.3' })
			})
		);
		expect(await checkForUpdate('1.0.0-beta.2', 'https://example.com')).toEqual({
			version: '1.0.0-beta.3',
			downloadUrl: RELEASES_URL
		});

		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue({
				ok: true,
				status: 200,
				json: async () => ({ version: '1.0.0' })
			})
		);
		expect(await checkForUpdate('1.0.0-beta.2', 'https://example.com')).toEqual({
			version: '1.0.0',
			downloadUrl: RELEASES_URL
		});
	});

	it('ignores a malicious downloadUrl injected into the payload — link always points at the hardcoded RELEASES_URL', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue({
				ok: true,
				status: 200,
				json: async () => ({ version: '2.0.0', downloadUrl: 'javascript:alert(1)' })
			})
		);
		const result = await checkForUpdate('1.0.0', 'https://example.com');
		expect(result?.downloadUrl).toBe(RELEASES_URL);
		expect(result?.downloadUrl).not.toBe('javascript:alert(1)');
	});

	it('throws UpdateCheckError on malformed JSON shape', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue({
				ok: true,
				status: 200,
				json: async () => ({ notVersion: 'oops' })
			})
		);
		await expect(checkForUpdate('1.0.0', 'https://example.com')).rejects.toBeInstanceOf(
			UpdateCheckError
		);
	});

	it('throws UpdateCheckError when version.json carries a non-SemVer version string instead of silently reporting up-to-date', async () => {
		for (const badVersion of ['', 'not-a-semver', '1.0']) {
			vi.stubGlobal(
				'fetch',
				vi.fn().mockResolvedValue({
					ok: true,
					status: 200,
					json: async () => ({ version: badVersion })
				})
			);
			await expect(
				checkForUpdate('1.0.0-beta.3', 'https://example.com'),
				`expected "${badVersion}" to reject`
			).rejects.toBeInstanceOf(UpdateCheckError);
		}
	});

	it('throws UpdateCheckError on HTTP failure', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue({
				ok: false,
				status: 500,
				json: async () => ({})
			})
		);
		await expect(checkForUpdate('1.0.0', 'https://example.com')).rejects.toBeInstanceOf(
			UpdateCheckError
		);
	});

	it('throws UpdateCheckError on network failure', async () => {
		vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));
		await expect(checkForUpdate('1.0.0', 'https://example.com')).rejects.toBeInstanceOf(
			UpdateCheckError
		);
	});

	it('is not a generic Error instance check only — UpdateCheckError is distinguishable', async () => {
		vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('boom')));
		try {
			await checkForUpdate('1.0.0', 'https://example.com');
			expect.unreachable();
		} catch (error) {
			expect(error).toBeInstanceOf(UpdateCheckError);
			expect((error as Error).name).toBe('UpdateCheckError');
		}
	});
});
