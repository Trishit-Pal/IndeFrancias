// frenchpath/scripts/verify-dist.mjs
// Build-output guard, run after `npm run build`: fails loudly if the shipped
// bundle is missing the bundled ASR model or version.json, or if the model
// leaked into the service worker's precache (defeating the opt-in web
// download from Task 8/10 — the model must stay same-origin but out of the
// app-shell cache).
import { access, readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

/** Hard ceiling for immediate SW precache (keeps mobile 4G first install lean). */
const MAX_PRECACHE_BYTES = 4_500_000;

// Plain `node` (no tsx/loader) runs this on CI's Node 22, which can't import
// .ts directly — read the manifest as text and regex out the constant,
// matching the convention already used by fetch-vosk-model.mjs.
const manifestSrc = await readFile('src/lib/speech/modelManifest.ts', 'utf8');
const MODEL_FILENAME = manifestSrc.match(/MODEL_FILENAME = '([^']+)'/)?.[1];
if (!MODEL_FILENAME) fail('could not read MODEL_FILENAME from modelManifest.ts');

const audioManifestSrc = await readFile('src/lib/audio/audioManifest.ts', 'utf8');
const AUDIO_PACK_SHA256 = audioManifestSrc.match(/AUDIO_PACK_SHA256\s*=\s*'([a-f0-9]{64})'/)?.[1];
if (!AUDIO_PACK_SHA256) fail('could not read AUDIO_PACK_SHA256 from audioManifest.ts');

const BUILD_DIR = path.resolve('build');

function fail(message) {
	console.error(`verify-dist: FAILED — ${message}`);
	process.exit(1);
}

async function fileExists(filePath) {
	return access(filePath).then(
		() => true,
		() => false
	);
}

// (a) the bundled ASR model and studio audio pack must be present
const modelPath = path.join(BUILD_DIR, 'models', MODEL_FILENAME);
if (!(await fileExists(modelPath))) {
	fail(`missing bundled model at build/models/${MODEL_FILENAME}`);
}
const audioDir = path.join(BUILD_DIR, 'audio');
const audioStampPath = path.join(audioDir, '.pack-sha256');
if (!(await fileExists(audioStampPath))) {
	fail('missing studio audio pack at build/audio/.pack-sha256 (run npm run audio:fetch)');
}
const audioStamp = (await readFile(audioStampPath, 'utf8')).trim();
if (audioStamp !== AUDIO_PACK_SHA256) {
	fail(`build/audio/.pack-sha256 mismatch: expected ${AUDIO_PACK_SHA256}, got ${audioStamp}`);
}
const audioFiles = (await readdir(audioDir)).filter((f) => f.endsWith('.mp3'));
if (audioFiles.length < 3000) {
	fail(`expected >= 3000 studio audio MP3 clips in build/audio/, found ${audioFiles.length}`);
}

// (b) the model must NOT leak into the service worker's precache
const swFiles = (await readdir(BUILD_DIR)).filter(
	(name) => /^(sw|workbox-.*)\.js$/.test(name) // skip .br/.gz — same content, plain text is enough
);
if (swFiles.length === 0) fail('no service worker output (sw.js / workbox-*.js) found in build/');

let precacheBytes = 0;
let precacheEntries = 0;
for (const name of swFiles) {
	const contents = await readFile(path.join(BUILD_DIR, name), 'utf8');
	if (contents.includes(MODEL_FILENAME)) {
		fail(`model filename "${MODEL_FILENAME}" leaked into service worker precache (${name})`);
	}
	// version.json must never be precached — checkForUpdate() needs a live
	// network fetch to detect a newer deployment (see src/lib/platform/updates.ts).
	// A precached copy would always compare equal to the running version.
	if (contents.includes('version.json')) {
		fail(`"version.json" leaked into service worker precache (${name})`);
	}
	if (contents.includes('deferred-lessons.json')) {
		fail(`"deferred-lessons.json" leaked into service worker precache (${name})`);
	}
	if (name === 'sw.js') {
		const urls = [...contents.matchAll(/url:[`"']([^`"']+)[`"']/g)].map((m) => m[1]);
		precacheEntries = urls.length;
		for (const rawUrl of urls) {
			if (/(?:^|\/)audio\//.test(rawUrl) || /\.mp3(?:$|\?)/.test(rawUrl)) {
				fail(`studio audio clip "${rawUrl}" leaked into service worker precache (${name})`);
			}
			const clean = rawUrl.replace(/^\/?(?:client\/)?/, '');
			const candidates =
				clean === ''
					? [path.join(BUILD_DIR, 'index.html')]
					: [path.join(BUILD_DIR, clean), path.join(BUILD_DIR, `${clean}.html`)];
			for (const candidate of candidates) {
				if (await fileExists(candidate)) {
					precacheBytes += (await stat(candidate)).size;
					break;
				}
			}
		}
	}
}

if (precacheBytes > MAX_PRECACHE_BYTES) {
	fail(
		`precache size ${(precacheBytes / 1024).toFixed(1)} KiB exceeds budget ${(MAX_PRECACHE_BYTES / 1024).toFixed(1)} KiB`
	);
}

// (c) version.json, deferred-lessons manifest, and SW deferred registry must be present
if (!(await fileExists(path.join(BUILD_DIR, 'version.json')))) {
	fail('missing build/version.json');
}
const deferredPath = path.join(BUILD_DIR, 'deferred-lessons.json');
if (!(await fileExists(deferredPath))) {
	fail('missing build/deferred-lessons.json');
}
const deferredUrls = JSON.parse(await readFile(deferredPath, 'utf8'));
if (!Array.isArray(deferredUrls) || deferredUrls.length === 0) {
	fail('build/deferred-lessons.json is empty or not an array');
}
const deferredSet = new Set(deferredUrls);
const swText = await readFile(path.join(BUILD_DIR, 'sw.js'), 'utf8');
if (!swText.includes('self.__FP_DEFERRED_LESSONS__=')) {
	fail('missing self.__FP_DEFERRED_LESSONS__ registry in build/sw.js');
}
const precacheMatches = [...swText.matchAll(/url:[`"']([^`"']+)[`"']/g)].map((m) => m[1]);
for (const rawUrl of precacheMatches) {
	if (/^\/?(?:client|prerendered)\//.test(rawUrl)) {
		fail(`raw SvelteKit output path "${rawUrl}" in SW precache (manifestTransform dropped?)`);
	}
	const normalized = rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`;
	if (deferredSet.has(normalized)) {
		fail(`deferred lesson "${normalized}" leaked into SW precache`);
	}
}
if (precacheBytes === 0) {
	fail('computed SW precache byte total is 0 — URL parser mismatch');
}

console.error(
	`verify-dist: OK — model, version.json, deferred-lessons present; SW precache clean (${precacheEntries} entries, ${(precacheBytes / 1024).toFixed(1)} KiB / ${(MAX_PRECACHE_BYTES / 1024).toFixed(1)} KiB budget)`
);
