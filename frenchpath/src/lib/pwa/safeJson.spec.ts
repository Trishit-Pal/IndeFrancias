import { describe, it, expect } from 'vitest';
import { parseUntrustedJson } from './safeJson';

describe('parseUntrustedJson', () => {
	it('parses ordinary JSON unchanged', () => {
		expect(parseUntrustedJson('{"a":[1,{"b":"c"}],"d":null}')).toEqual({
			a: [1, { b: 'c' }],
			d: null
		});
	});

	it('drops __proto__, constructor and prototype keys at every depth', () => {
		const parsed = parseUntrustedJson(
			'{"__proto__":{"polluted":true},"keep":{"constructor":{"x":1},"prototype":2,"ok":3},"list":[{"__proto__":1,"n":1}]}'
		) as Record<string, unknown>;
		expect(parsed).toEqual({ keep: { ok: 3 }, list: [{ n: 1 }] });
		expect(Object.keys(parsed)).not.toContain('__proto__');
	});

	it('leaves Object.prototype alone even after spreading the result', () => {
		const parsed = parseUntrustedJson('{"__proto__":{"polluted":true}}') as object;
		const copy = { ...parsed } as Record<string, unknown>;
		expect(copy.polluted).toBeUndefined();
		expect(({} as Record<string, unknown>).polluted).toBeUndefined();
	});

	it('still throws on invalid syntax', () => {
		expect(() => parseUntrustedJson('{nope')).toThrow(SyntaxError);
	});
});
