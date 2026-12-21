import { describe, it, expect, vi, afterEach } from 'vitest';
import {
	LEGACY_OVERWRITE_FLAG,
	hasLegacyOverwriteFlag,
	assertLegacyOverwriteAllowed
} from '../../../scripts/lib/legacyScriptGuard';

describe('legacyScriptGuard', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('refuses execution unless --force-legacy-overwrite is explicitly passed', () => {
		expect(hasLegacyOverwriteFlag(['node', 'scripts/seed-b1-c1.ts'])).toBe(false);
		expect(hasLegacyOverwriteFlag(['node', 'scripts/seed-b1-c1.ts', LEGACY_OVERWRITE_FLAG])).toBe(
			true
		);

		const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
			throw new Error(`EXIT:${code}`);
		}) as never);

		expect(() => assertLegacyOverwriteAllowed('seed-b1-c1.ts', ['node', 'seed-b1-c1.ts'])).toThrow(
			'EXIT:1'
		);
		expect(errSpy).toHaveBeenCalledOnce();
		expect(exitSpy).toHaveBeenCalledWith(1);

		expect(() =>
			assertLegacyOverwriteAllowed('seed-b1-c1.ts', [
				'node',
				'seed-b1-c1.ts',
				LEGACY_OVERWRITE_FLAG
			])
		).not.toThrow();
	});
});
