import {
	classifyViewport,
	type ScreenOrientationKind,
	type ViewportTier
} from './viewportGeometry';

export interface SafeAreaInsetsPx {
	top: number;
	right: number;
	bottom: number;
	left: number;
}

export interface ReactiveViewportState {
	width: number;
	height: number;
	visualWidth: number;
	visualHeight: number;
	visualOffsetTop: number;
	visualOffsetLeft: number;
	safeInsets: SafeAreaInsetsPx;
	orientation: ScreenOrientationKind;
	compactLandscape: boolean;
	keyboardOpen: boolean;
	pointerCoarse: boolean;
	dualHorizontalSegments: boolean;
	dpr: number;
	tier: ViewportTier;
	/** Monotonic counter bumped on resize/orientation/visualViewport changes. */
	revision: number;
}

export const viewport = $state<ReactiveViewportState>({
	width: 0,
	height: 0,
	visualWidth: 0,
	visualHeight: 0,
	visualOffsetTop: 0,
	visualOffsetLeft: 0,
	safeInsets: { top: 0, right: 0, bottom: 0, left: 0 },
	orientation: 'portrait',
	compactLandscape: false,
	keyboardOpen: false,
	pointerCoarse: false,
	dualHorizontalSegments: false,
	dpr: 1,
	tier: 'phone',
	revision: 0
});

/**
 * Reads safe-area-inset CSS variables in px from :root (returns 0 on SSR or unsupported browsers).
 */
export function readSafeAreaInsets(): { top: number; right: number; bottom: number; left: number } {
	if (typeof window === 'undefined' || typeof document === 'undefined') {
		return { top: 0, right: 0, bottom: 0, left: 0 };
	}
	const probe = document.createElement('div');
	probe.style.cssText =
		'position:fixed;inset:0;visibility:hidden;pointer-events:none;' +
		'padding-top:env(safe-area-inset-top,0px);padding-right:env(safe-area-inset-right,0px);' +
		'padding-bottom:env(safe-area-inset-bottom,0px);padding-left:env(safe-area-inset-left,0px);';
	document.body.appendChild(probe);
	const cs = getComputedStyle(probe);
	const insets = {
		top: parseFloat(cs.paddingTop) || 0,
		right: parseFloat(cs.paddingRight) || 0,
		bottom: parseFloat(cs.paddingBottom) || 0,
		left: parseFloat(cs.paddingLeft) || 0
	};
	probe.remove();
	return insets;
}

/**
 * Attaches orientation, resize, pointer capability, and visualViewport listeners.
 * Called once from root +layout.svelte onMount; returns its cleanup callback.
 */
export function initViewportObserver(): () => void {
	if (typeof window === 'undefined') return () => {};

	const coarseQuery = window.matchMedia?.('(pointer: coarse)');
	const landscapeQuery = window.matchMedia?.('(orientation: landscape)');
	const dualSegmentQuery = window.matchMedia?.('(horizontal-viewport-segments: 2)');
	let rafId: number | null = null;
	let insetRafId: number | null = null;
	let settleTimer: ReturnType<typeof setTimeout> | null = null;

	function sync(bumpRevision = true) {
		const width = window.innerWidth;
		const height = window.innerHeight;
		const vv = window.visualViewport;
		const visualWidth = vv?.width ?? width;
		const visualHeight = vv?.height ?? height;
		const visualOffsetTop = vv?.offsetTop ?? 0;
		const visualOffsetLeft = vv?.offsetLeft ?? 0;
		const pointerCoarse = Boolean(coarseQuery?.matches);
		const dualHorizontalSegments = Boolean(dualSegmentQuery?.matches);
		const dpr =
			typeof window.devicePixelRatio === 'number' && window.devicePixelRatio > 0
				? window.devicePixelRatio
				: 1;

		// Prefer Screen Orientation API when available, falling back to matchMedia / dimensions.
		const screenType =
			typeof screen !== 'undefined' && screen.orientation?.type
				? screen.orientation.type
				: landscapeQuery
					? landscapeQuery.matches
						? 'landscape-primary'
						: 'portrait-primary'
					: null;

		const next = classifyViewport({
			width,
			height,
			orientationType: screenType,
			visualHeight,
			pointerCoarse,
			dualHorizontalSegments
		});

		const prevKeyboard = viewport.keyboardOpen;
		const geometryChanged =
			width !== viewport.width ||
			height !== viewport.height ||
			next.orientation !== viewport.orientation ||
			!bumpRevision;

		viewport.width = width;
		viewport.height = height;
		viewport.visualWidth = visualWidth;
		viewport.visualHeight = visualHeight;
		viewport.visualOffsetTop = visualOffsetTop;
		viewport.visualOffsetLeft = visualOffsetLeft;
		if (geometryChanged) {
			if (bumpRevision) {
				viewport.safeInsets = readSafeAreaInsets();
			} else if (insetRafId === null) {
				// Defer initial safe-area probe off the synchronous hydration frame to avoid forced layout.
				insetRafId = window.requestAnimationFrame(() => {
					insetRafId = null;
					viewport.safeInsets = readSafeAreaInsets();
				});
			}
		}
		viewport.orientation = next.orientation;
		viewport.compactLandscape = next.compactLandscape;
		viewport.keyboardOpen = next.keyboardOpen;
		viewport.pointerCoarse = pointerCoarse;
		viewport.dualHorizontalSegments = next.dualHorizontalSegments;
		viewport.dpr = dpr;
		viewport.tier = next.tier;

		if (bumpRevision) viewport.revision += 1;

		// Expose semantic state attributes for CSS diagnostics & soft-keyboard scroll recovery.
		document.documentElement.dataset.orientation = next.orientation;
		document.documentElement.dataset.tier = next.tier;
		document.documentElement.dataset.pointer = pointerCoarse ? 'coarse' : 'fine';
		document.documentElement.classList.toggle('fp-keyboard-open', next.keyboardOpen);
		document.documentElement.classList.toggle('fp-dual-segment', next.dualHorizontalSegments);

		if (!prevKeyboard && next.keyboardOpen) {
			const active = document.activeElement;
			if (
				active instanceof HTMLInputElement ||
				active instanceof HTMLTextAreaElement ||
				active instanceof HTMLSelectElement
			) {
				const reduced =
					document.documentElement.classList.contains('reduce-motion') ||
					Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
				active.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
			}
		}
	}

	function scheduleSync() {
		if (rafId !== null) return;
		rafId = window.requestAnimationFrame(() => {
			rafId = null;
			sync(true);
		});
	}

	function onOrientationChange() {
		scheduleSync();
		// iOS Safari and Android WebView settle final innerHeight/visualViewport ~150ms post-rotate.
		if (settleTimer) clearTimeout(settleTimer);
		settleTimer = setTimeout(() => {
			settleTimer = null;
			sync(true);
		}, 180);
	}

	sync(false);

	window.addEventListener('resize', scheduleSync, { passive: true });
	window.addEventListener('orientationchange', onOrientationChange, { passive: true });
	screen.orientation?.addEventListener?.('change', onOrientationChange);
	window.visualViewport?.addEventListener('resize', scheduleSync, { passive: true });
	window.visualViewport?.addEventListener('scroll', scheduleSync, { passive: true });
	coarseQuery?.addEventListener?.('change', scheduleSync);
	landscapeQuery?.addEventListener?.('change', onOrientationChange);
	dualSegmentQuery?.addEventListener?.('change', scheduleSync);

	return () => {
		if (rafId !== null) window.cancelAnimationFrame(rafId);
		if (insetRafId !== null) window.cancelAnimationFrame(insetRafId);
		if (settleTimer) clearTimeout(settleTimer);
		window.removeEventListener('resize', scheduleSync);
		window.removeEventListener('orientationchange', onOrientationChange);
		screen.orientation?.removeEventListener?.('change', onOrientationChange);
		window.visualViewport?.removeEventListener('resize', scheduleSync);
		window.visualViewport?.removeEventListener('scroll', scheduleSync);
		coarseQuery?.removeEventListener?.('change', scheduleSync);
		landscapeQuery?.removeEventListener?.('change', onOrientationChange);
		dualSegmentQuery?.removeEventListener?.('change', scheduleSync);
	};
}
