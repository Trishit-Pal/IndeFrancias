import { describe, expect, it } from 'vitest';
import { formatNavBadgeCount } from './dueBadge';

describe('formatNavBadgeCount', () => {
	it('returns null for zero, negative, or non-finite counts', () => {
		expect(formatNavBadgeCount(0)).toBeNull();
		expect(formatNavBadgeCount(-3)).toBeNull();
		expect(formatNavBadgeCount(Number.NaN)).toBeNull();
		expect(formatNavBadgeCount(Number.POSITIVE_INFINITY)).toBeNull();
	});

	it('formats positive counts and caps above 99 at 99+', () => {
		expect(formatNavBadgeCount(1)).toBe('1');
		expect(formatNavBadgeCount(14)).toBe('14');
		expect(formatNavBadgeCount(99)).toBe('99');
		expect(formatNavBadgeCount(100)).toBe('99+');
		expect(formatNavBadgeCount(240)).toBe('99+');
		expect(formatNavBadgeCount(7.9)).toBe('7');
	});
});
