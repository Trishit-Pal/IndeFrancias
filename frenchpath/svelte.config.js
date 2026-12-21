import adapter from '@sveltejs/adapter-static';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	compilerOptions: {
		// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
		runes: ({ filename }) => (filename.split(/[/\\]/).includes('node_modules') ? undefined : true)
	},
	kit: {
		// SPA / offline-first: no server at runtime. The 200.html shell boots
		// client-side and handles every route (incl. dynamic /learn/[unitId]).
		adapter: adapter({ fallback: '200.html', precompress: true, strict: false }),
		// Emit absolute paths from resolve() (e.g. /learn/...). Relative paths
		// resolve against the wrong base under the SW navigateFallback.
		paths: { relative: false },
		// Inline small component CSS chunks into prerendered HTML to eliminate
		// slow-4G render-blocking stylesheet waterfalls (style-src already allows inline).
		inlineStyleThreshold: 6144,
		csp: {
			mode: 'hash',
			directives: {
				'default-src': ['self'],
				// unsafe-eval needed for vosk-browser: its Emscripten WASM runtime
				// calls new Function() during its own startup (createNamedFunction/
				// extendError idiom), independent of WebAssembly.instantiate itself.
				// 'wasm-unsafe-eval' does not cover this — confirmed empirically.
				// Approved by project owner after documented risk investigation
				// (.superpowers/sdd/task-10-csp-fix-report.md).
				'script-src': ['self', 'unsafe-eval'],
				// blob: (invariant 4 amendment c, owner-approved 2026-11-10): the on-device speech
				// engine reads the hash-verified speaking pack from an in-memory blob: URL inside
				// its blob: worker. blob: only references data this origin created; no external origin.
				'connect-src': ['self', 'blob:'],
				'img-src': ['self', 'data:'],
				// blob: (amendment c): RecordCompare plays the learner's own in-memory recording.
				'media-src': ['self', 'blob:'],
				'style-src': ['self', 'unsafe-inline'],
				'object-src': ['none'],
				'base-uri': ['self'],
				'frame-ancestors': ['none'],
				// The app embeds nothing and posts no forms; neither directive falls back to default-src.
				'frame-src': ['none'],
				'form-action': ['self'],
				'manifest-src': ['self'],
				// blob: needed for vosk-browser, which bundles and spawns its worker
				// from a blob: URL rather than a same-origin module URL.
				'worker-src': ['self', 'blob:']
			}
		}
	}
};

export default config;
