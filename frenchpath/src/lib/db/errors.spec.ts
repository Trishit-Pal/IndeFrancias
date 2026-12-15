import { describe, it, expect } from 'vitest';
import { isStorageQuotaError, isStorageUnavailableError } from './errors';

describe('isStorageQuotaError', () => {
	it('recognises DOMException QuotaExceededError and Firefox legacy name', () => {
		expect(isStorageQuotaError(new DOMException('full', 'QuotaExceededError'))).toBe(true);
		expect(isStorageQuotaError({ name: 'NS_ERROR_DOM_QUOTA_REACHED', message: '' })).toBe(true);
	});

	it('recognises wrapped cause errors', () => {
		const inner = new DOMException('The quota has been exceeded.', 'QuotaExceededError');
		expect(isStorageQuotaError(new Error('Transaction aborted', { cause: inner }))).toBe(true);
	});

	it('ignores unrelated errors', () => {
		expect(isStorageQuotaError(new Error('Network offline'))).toBe(false);
		expect(isStorageQuotaError(null)).toBe(false);
	});
});

describe('isStorageUnavailableError', () => {
	it('recognises SecurityError, InvalidStateError, and private-mode UnknownError', () => {
		expect(isStorageUnavailableError(new DOMException('denied', 'SecurityError'))).toBe(true);
		expect(isStorageUnavailableError(new DOMException('mutation', 'InvalidStateError'))).toBe(true);
		expect(
			isStorageUnavailableError(
				new DOMException('Internal error opening backing store for indexedDB.open.', 'UnknownError')
			)
		).toBe(true);
		expect(
			isStorageUnavailableError(new Error('IndexedDB is not available in this environment.'))
		).toBe(true);
	});

	it('ignores ordinary runtime errors', () => {
		expect(isStorageUnavailableError(new Error('Bad payload'))).toBe(false);
		expect(isStorageUnavailableError(new DOMException('abort', 'AbortError'))).toBe(false);
	});
});
