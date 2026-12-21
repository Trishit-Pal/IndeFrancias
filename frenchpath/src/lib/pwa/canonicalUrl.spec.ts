import { describe, expect, it } from 'vitest';
import { SITE_ORIGIN, canonicalUrl } from './canonicalUrl';

describe('canonicalUrl', () => {
	it('returns the root origin with trailing slash for home and SPA fallback paths', () => {
		expect(canonicalUrl('/')).toBe(`${SITE_ORIGIN}/`);
		expect(canonicalUrl('/200')).toBe(`${SITE_ORIGIN}/`);
		expect(canonicalUrl('/200.html')).toBe(`${SITE_ORIGIN}/`);
	});

	it('preserves subpaths without trailing slashes, query strings, or hashes', () => {
		expect(canonicalUrl('/privacy')).toBe(`${SITE_ORIGIN}/privacy`);
		expect(canonicalUrl('/privacy/')).toBe(`${SITE_ORIGIN}/privacy`);
		expect(canonicalUrl('/lexicon?q=bonjour#top')).toBe(`${SITE_ORIGIN}/lexicon`);
		expect(canonicalUrl('/exam/delf-a2/')).toBe(`${SITE_ORIGIN}/exam/delf-a2`);
	});
});
