import { describe, expect, it } from 'vitest';
import { accentCase, insertAtSelection } from './accentInsert';

describe('insertAtSelection', () => {
	it('inserts at the caret', () => {
		expect(insertAtSelection('cafe', 3, 3, 'é')).toEqual({ text: 'cafée', caret: 4 });
	});

	it('replaces a selection', () => {
		expect(insertAtSelection('abcd', 1, 3, 'é')).toEqual({ text: 'aéd', caret: 2 });
	});

	it('appends when the selection is unknown', () => {
		expect(insertAtSelection('fran', null, null, 'ç')).toEqual({ text: 'franç', caret: 5 });
	});

	it('clamps a selection that points past the end', () => {
		expect(insertAtSelection('ab', 9, 12, 'à')).toEqual({ text: 'abà', caret: 3 });
	});

	it('works on an empty value', () => {
		expect(insertAtSelection('', 0, 0, 'œ')).toEqual({ text: 'œ', caret: 1 });
	});
});

describe('accentCase', () => {
	it('upper-cases letters, including the ligature', () => {
		expect(accentCase('é', true)).toBe('É');
		expect(accentCase('œ', true)).toBe('Œ');
	});

	it('leaves the apostrophe and lower case alone', () => {
		expect(accentCase('’', true)).toBe('’');
		expect(accentCase('é', false)).toBe('é');
	});
});
