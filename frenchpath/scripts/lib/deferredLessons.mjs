// Shared helpers for deferring non-placement B1–C1 lesson chunks out of initial
// 4G Service Worker precache while keeping full 58-unit offline availability.
export const PLACEMENT_ANCHOR_KEYS = new Set([
	'b1/unit-02',
	'b1/unit-06',
	'b1/unit-10',
	'b2/unit-02',
	'b2/unit-06',
	'b2/unit-10'
]);

const UPPER_PACK_RE = /content\/packs\/((?:b1|b2|c1)\/unit-\d+)\.json$/;

/**
 * Given a Vite client manifest object, returns normalized `/_app/immutable/chunks/...`
 * URL paths for B1–C1 lesson packs that are NOT `/placement` anchors.
 *
 * @param {Record<string, { file?: string }>} manifest
 * @returns {string[]}
 */
export function deferredLessonPathsFromManifest(manifest) {
	const paths = new Set();
	for (const [key, entry] of Object.entries(manifest)) {
		const normalizedKey = key.replace(/\\/g, '/');
		const match = normalizedKey.match(UPPER_PACK_RE);
		if (!match) continue;
		if (PLACEMENT_ANCHOR_KEYS.has(match[1])) continue;
		if (!entry?.file) continue;
		paths.add(entry.file.startsWith('/') ? entry.file : `/${entry.file}`);
	}
	return [...paths].sort();
}
