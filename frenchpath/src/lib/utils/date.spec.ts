import { describe, it, expect } from 'vitest';
import { todayKey, daysBetween, daysUntilDate, lastNDayKeys, nextNDayKeys } from './date';

describe('todayKey', () => {
	it('formats a date as YYYY-MM-DD with zero padding', () => {
		expect(todayKey(new Date('2026-03-05T10:00:00'))).toBe('2026-03-05');
		expect(todayKey(new Date('2026-11-20T23:59:00'))).toBe('2026-11-20');
	});
});

describe('daysBetween', () => {
	it('counts whole days (signed) between two day keys', () => {
		expect(daysBetween('2026-01-01', '2026-01-04')).toBe(3);
		expect(daysBetween('2026-01-10', '2026-01-09')).toBe(-1);
		expect(daysBetween('2026-01-01', '2026-01-01')).toBe(0);
	});
});

describe('daysUntilDate', () => {
	it('computes whole local calendar days regardless of time of day', () => {
		expect(daysUntilDate('2026-12-20', new Date('2026-12-15T23:55:00'))).toBe(5);
		expect(daysUntilDate('2026-12-15', new Date('2026-12-15T00:05:00'))).toBe(0);
		expect(daysUntilDate('2026-12-10', new Date('2026-12-15T10:00:00'))).toBe(0);
		expect(daysUntilDate(null)).toBeNull();
		expect(daysUntilDate('not-a-date')).toBeNull();
	});
});

describe('lastNDayKeys', () => {
	it('returns N keys ending on the given date, oldest first', () => {
		expect(lastNDayKeys(3, new Date('2026-03-05T12:00:00'))).toEqual([
			'2026-03-03',
			'2026-03-04',
			'2026-03-05'
		]);
	});
});

describe('nextNDayKeys', () => {
	it('returns N keys starting on the given date, oldest first', () => {
		expect(nextNDayKeys(3, new Date('2026-03-05T12:00:00'))).toEqual([
			'2026-03-05',
			'2026-03-06',
			'2026-03-07'
		]);
	});
});
