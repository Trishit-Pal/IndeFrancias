// Shared geometry and ResizeObserver measurement helpers for VoyageDesktopRail & VoyageMobileRail.
import type { UnitSummary } from '$lib/content/schema';
import type { CityGlyphKey } from './CityGlyph.svelte';

export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1';

export interface RouteBand {
	level: CefrLevel;
	city: {
		level: CefrLevel;
		city: string;
		glyph: CityGlyphKey;
		color: string;
	};
	units: UnitSummary[];
	completed: number;
	done: boolean;
	active: boolean;
}

export type Pt = { x: number; y: number };
export type Box = { w: number; h: number };
export type Measured = { box: Box; pts: Pt[] };

export function measureRailNodes(rail: HTMLElement, nodes: HTMLElement[]): Measured {
	const r = rail.getBoundingClientRect();
	const pts = nodes.filter(Boolean).map((el) => {
		const b = el.getBoundingClientRect();
		return { x: b.left - r.left + b.width / 2, y: b.top - r.top + b.height / 2 };
	});
	return { box: { w: r.width, h: r.height }, pts };
}

export function watchRailLayout(
	rail: HTMLElement | null,
	nodes: () => HTMLElement[],
	apply: (measured: Measured) => void
): () => void {
	if (!rail) return () => {};
	let raf = 0;
	const run = () => {
		cancelAnimationFrame(raf);
		raf = requestAnimationFrame(() => apply(measureRailNodes(rail, nodes())));
	};
	run();
	const ro = new ResizeObserver(run);
	ro.observe(rail);
	let fontsCancelled = false;
	if (typeof document !== 'undefined' && document.fonts?.ready) {
		void document.fonts.ready.then(() => {
			if (!fontsCancelled) run();
		});
	}
	return () => {
		fontsCancelled = true;
		ro.disconnect();
		cancelAnimationFrame(raf);
	};
}

export function smoothPath(pts: Pt[]): string {
	if (pts.length < 2) return pts.length === 1 ? `M ${pts[0].x} ${pts[0].y}` : '';
	let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
	for (let i = 0; i < pts.length - 1; i++) {
		const p0 = pts[i - 1] ?? pts[i];
		const p1 = pts[i];
		const p2 = pts[i + 1];
		const p3 = pts[i + 2] ?? p2;
		const c1x = p1.x + (p2.x - p0.x) / 6;
		const c1y = p1.y + (p2.y - p0.y) / 6;
		const c2x = p2.x - (p3.x - p1.x) / 6;
		const c2y = p2.y - (p3.y - p1.y) / 6;
		d += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)} ${c2x.toFixed(2)} ${c2y.toFixed(2)} ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
	}
	return d;
}

export function withBulges(pts: Pt[], axis: 'x' | 'y', amount: number): Pt[] {
	const out: Pt[] = [];
	pts.forEach((p, i) => {
		out.push(p);
		const n = pts[i + 1];
		if (!n) return;
		const mid = { x: (p.x + n.x) / 2, y: (p.y + n.y) / 2 };
		const sign = i % 2 === 0 ? -1 : 1;
		out.push(
			axis === 'y' ? { ...mid, y: mid.y + sign * amount } : { ...mid, x: mid.x - sign * amount }
		);
	});
	return out;
}
