import { describe, it, expect } from 'vitest';
import { deferredLessonPathsFromManifest } from '../../../scripts/lib/deferredLessons.mjs';

describe('deferredLessonPathsFromManifest', () => {
	it('defers non-anchor B1–C1 packs and retains A1/A2 and placement anchors in precache', () => {
		const manifest = {
			'src/content/packs/a1/unit-01.json': { file: '_app/immutable/chunks/a1u1.js' },
			'src/content/packs/a2/unit-06.json': { file: '_app/immutable/chunks/a2u6.js' },
			'src/content/packs/b1/unit-01.json': { file: '_app/immutable/chunks/b1u1.js' },
			'src/content/packs/b1/unit-02.json': { file: '_app/immutable/chunks/b1u2-anchor.js' },
			'src/content/packs/b2/unit-06.json': { file: '_app/immutable/chunks/b2u6-anchor.js' },
			'src/content/packs/b2/unit-07.json': { file: '_app/immutable/chunks/b2u7.js' },
			'src/content/packs/c1/unit-01.json': { file: '_app/immutable/chunks/c1u1.js' },
			'src/routes/+layout.svelte': { file: '_app/immutable/chunks/layout.js' }
		};
		expect(deferredLessonPathsFromManifest(manifest)).toEqual([
			'/_app/immutable/chunks/b1u1.js',
			'/_app/immutable/chunks/b2u7.js',
			'/_app/immutable/chunks/c1u1.js'
		]);
	});
});
