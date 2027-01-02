import { describe, expect, it } from 'vitest';
import { classifyViewport, computePopoverPosition } from './viewportGeometry';

describe('classifyViewport', () => {
	it('classifies ultra-narrow cover phones as cover portrait', () => {
		const res = classifyViewport({ width: 320, height: 568, pointerCoarse: true });
		expect(res).toEqual({
			orientation: 'portrait',
			compactLandscape: false,
			keyboardOpen: false,
			dualHorizontalSegments: false,
			tier: 'cover'
		});
	});

	it('classifies portrait phones, unfolded foldables, portrait tablets, and compact Tauri windows', () => {
		expect(classifyViewport({ width: 390, height: 844, pointerCoarse: true }).tier).toBe('phone');
		const foldable = classifyViewport({
			width: 717,
			height: 882,
			pointerCoarse: true,
			dualHorizontalSegments: true
		});
		expect(foldable.orientation).toBe('portrait');
		expect(foldable.compactLandscape).toBe(false);
		expect(foldable.dualHorizontalSegments).toBe(true);
		expect(foldable.tier).toBe('medium-rail');

		expect(classifyViewport({ width: 760, height: 560, pointerCoarse: false }).tier).toBe(
			'medium-rail'
		);
		expect(classifyViewport({ width: 768, height: 1024 }).tier).toBe('medium-rail');
	});

	it('switches short landscape phones (even >=768px wide) into landscape-rail tier', () => {
		for (const [width, height] of [
			[667, 375],
			[844, 390],
			[915, 412]
		]) {
			const res = classifyViewport({
				width,
				height,
				orientationType: 'landscape-primary',
				pointerCoarse: true
			});
			expect(res.orientation).toBe('landscape');
			expect(res.compactLandscape).toBe(true);
			expect(res.tier).toBe('landscape-rail');
		}
	});

	it('classifies landscape tablets, laptops, wide desktops, and ultrawides', () => {
		expect(classifyViewport({ width: 1024, height: 768 }).tier).toBe('desktop');
		expect(classifyViewport({ width: 1280, height: 800 }).tier).toBe('wide');
		expect(classifyViewport({ width: 2560, height: 1440 }).tier).toBe('ultrawide');
	});

	it('detects virtual keyboard on touch/mobile viewports without false positives on desktop', () => {
		const mobileKb = classifyViewport({
			width: 390,
			height: 844,
			visualHeight: 510,
			pointerCoarse: true
		});
		expect(mobileKb.keyboardOpen).toBe(true);

		const desktopFine = classifyViewport({
			width: 1440,
			height: 900,
			visualHeight: 620,
			pointerCoarse: false
		});
		expect(desktopFine.keyboardOpen).toBe(false);
	});
});

describe('computePopoverPosition', () => {
	it('clamps horizontally inside a 280px cover screen with safe margins', () => {
		const pos = computePopoverPosition(
			{ top: 100, bottom: 124, left: 210, right: 260 },
			{ width: 288, height: 180 },
			{ width: 280, height: 653 }
		);
		expect(pos.left).toBe(12);
		expect(pos.maxWidth).toBe(256);
		expect(pos.placement).toBe('below');
		expect(pos.top).toBe(132);
	});

	it('flips above when anchor is near the bottom of the screen', () => {
		const pos = computePopoverPosition(
			{ top: 720, bottom: 748, left: 40, right: 120 },
			{ width: 240, height: 180 },
			{ width: 390, height: 844 }
		);
		expect(pos.placement).toBe('above');
		expect(pos.top).toBe(532);
	});

	it('clamps cleanly inside a 375px-tall landscape phone with notch safe insets', () => {
		const pos = computePopoverPosition(
			{ top: 180, bottom: 204, left: 20, right: 90 },
			{ width: 280, height: 220 },
			{ width: 844, height: 390 },
			{ left: 47, right: 47, top: 0, bottom: 21 }
		);
		expect(pos.left).toBe(47);
		expect(pos.top).toBeGreaterThanOrEqual(12);
		expect(pos.top + Math.min(220, pos.maxHeight)).toBeLessThanOrEqual(390 - 21);
		expect(pos.placement).toBe('clamped');
	});

	it('respects visualViewport offsetTop and reduced height when soft keyboard is open', () => {
		const pos = computePopoverPosition(
			{ top: 340, bottom: 364, left: 50, right: 130 },
			{ width: 240, height: 180 },
			{ width: 390, height: 420, offsetTop: 20 }
		);
		expect(pos.placement).toBe('above');
		expect(pos.top).toBeGreaterThanOrEqual(32);
		expect(pos.top + 180).toBeLessThanOrEqual(440 - 12);
	});
});
