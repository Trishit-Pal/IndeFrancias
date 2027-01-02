export type ScreenOrientationKind = 'portrait' | 'landscape';

export type ViewportTier =
	'cover' | 'phone' | 'landscape-rail' | 'medium-rail' | 'desktop' | 'wide' | 'ultrawide';

export interface ViewportMetrics {
	width: number;
	height: number;
	orientationType?: string | null;
	visualHeight?: number | null;
	pointerCoarse?: boolean;
	dualHorizontalSegments?: boolean;
}

export interface ViewportClassification {
	orientation: ScreenOrientationKind;
	compactLandscape: boolean;
	keyboardOpen: boolean;
	dualHorizontalSegments: boolean;
	tier: ViewportTier;
}

/** Max height in CSS px where a landscape screen switches to compact rail chrome. */
export const COMPACT_LANDSCAPE_MAX_HEIGHT = 500;

/** Min height reduction (and max ratio) treated as an active touch soft keyboard. */
const KEYBOARD_MIN_DELTA_PX = 120;
const KEYBOARD_MAX_HEIGHT_RATIO = 0.75;

/**
 * Classifies the current screen geometry, orientation, and virtual keyboard state.
 * Pure and DOM-free so unit tests can exercise every device ratio directly.
 */
export function classifyViewport(metrics: ViewportMetrics): ViewportClassification {
	const width = Math.max(0, metrics.width);
	const height = Math.max(0, metrics.height);

	let orientation: ScreenOrientationKind;
	if (metrics.orientationType?.startsWith('landscape')) {
		orientation = 'landscape';
	} else if (metrics.orientationType?.startsWith('portrait')) {
		orientation = 'portrait';
	} else {
		orientation = width > height ? 'landscape' : 'portrait';
	}

	const compactLandscape =
		orientation === 'landscape' && height > 0 && height <= COMPACT_LANDSCAPE_MAX_HEIGHT;

	const visualHeight =
		typeof metrics.visualHeight === 'number' && metrics.visualHeight > 0
			? metrics.visualHeight
			: height;
	const heightDrop = height - visualHeight;
	const touchContext = Boolean(metrics.pointerCoarse) || width < 1024;
	const keyboardOpen =
		touchContext &&
		height > 0 &&
		heightDrop >= KEYBOARD_MIN_DELTA_PX &&
		visualHeight / height <= KEYBOARD_MAX_HEIGHT_RATIO;

	const dualHorizontalSegments = Boolean(metrics.dualHorizontalSegments);

	let tier: ViewportTier;
	if (compactLandscape) {
		tier = 'landscape-rail';
	} else if (width < 360) {
		tier = 'cover';
	} else if (width < 600) {
		tier = 'phone';
	} else if (width < 1024) {
		tier = 'medium-rail';
	} else if (width < 1280) {
		tier = 'desktop';
	} else if (width < 1600) {
		tier = 'wide';
	} else {
		tier = 'ultrawide';
	}

	return { orientation, compactLandscape, keyboardOpen, dualHorizontalSegments, tier };
}

export interface RectBox {
	top: number;
	bottom: number;
	left: number;
	right: number;
}

export interface PopoverSize {
	width: number;
	height: number;
}

export interface VisualViewportBox {
	width: number;
	height: number;
	offsetTop?: number;
	offsetLeft?: number;
}

export interface SafeAreaInsets {
	top?: number;
	right?: number;
	bottom?: number;
	left?: number;
}

export interface PopoverPlacement {
	left: number;
	top: number;
	maxWidth: number;
	maxHeight: number;
	placement: 'below' | 'above' | 'clamped';
}

/**
 * Computes fixed viewport coordinates for an anchored popover (e.g. GlossPopover)
 * clamped inside visualViewport bounds and all four display safe-area insets.
 */
export function computePopoverPosition(
	anchor: RectBox,
	popover: PopoverSize,
	viewportBox: VisualViewportBox,
	safe: SafeAreaInsets = {},
	gap = 8,
	pad = 12
): PopoverPlacement {
	const offsetLeft = viewportBox.offsetLeft ?? 0;
	const offsetTop = viewportBox.offsetTop ?? 0;
	const insetLeft = Math.max(pad, safe.left ?? 0);
	const insetRight = Math.max(pad, safe.right ?? 0);
	const insetTop = Math.max(pad, safe.top ?? 0);
	const insetBottom = Math.max(pad, safe.bottom ?? 0);

	const minLeft = offsetLeft + insetLeft;
	const maxRight = Math.max(minLeft + 120, offsetLeft + viewportBox.width - insetRight);
	const minTop = offsetTop + insetTop;
	const maxBottom = Math.max(minTop + 100, offsetTop + viewportBox.height - insetBottom);

	const maxWidth = Math.max(120, maxRight - minLeft);
	const maxHeight = Math.max(100, maxBottom - minTop);
	const effectiveWidth = Math.min(Math.max(120, popover.width), maxWidth);
	const effectiveHeight = Math.min(Math.max(80, popover.height), maxHeight);

	const left = Math.round(Math.max(minLeft, Math.min(anchor.left, maxRight - effectiveWidth)));

	const spaceBelow = maxBottom - (anchor.bottom + gap);
	const spaceAbove = anchor.top - gap - minTop;

	let top: number;
	let placement: PopoverPlacement['placement'];
	if (spaceBelow >= effectiveHeight) {
		top = anchor.bottom + gap;
		placement = 'below';
	} else if (spaceAbove >= effectiveHeight) {
		top = anchor.top - gap - effectiveHeight;
		placement = 'above';
	} else {
		placement = 'clamped';
		const candidate =
			spaceAbove > spaceBelow ? anchor.top - gap - effectiveHeight : anchor.bottom + gap;
		top = Math.max(minTop, Math.min(candidate, maxBottom - effectiveHeight));
	}

	return {
		left,
		top: Math.round(top),
		maxWidth: Math.round(maxWidth),
		maxHeight: Math.round(maxHeight),
		placement
	};
}
