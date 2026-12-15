import { describe, it, expect, vi, afterEach } from 'vitest';
import { logDevError, logDevWarn } from './logger';

describe('dev-only client logger', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('stays silent when isDev is false (production policy)', () => {
		const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

		logDevError('home', 'load failed', new Error('boom'), false);
		logDevWarn('db', 'storage quota exceeded', 'QuotaExceededError', false);

		expect(errSpy).not.toHaveBeenCalled();
		expect(warnSpy).not.toHaveBeenCalled();
	});

	it('emits structured [scope] markers when isDev is true', () => {
		const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		const cause = new Error('offline');

		logDevError('lexicon', 'all syllabus load failed', cause, true);
		logDevWarn('db', 'storage unavailable', 'SecurityError', true);

		expect(errSpy).toHaveBeenCalledWith('[lexicon] all syllabus load failed', cause);
		expect(warnSpy).toHaveBeenCalledWith('[db] storage unavailable: SecurityError');
	});
});
