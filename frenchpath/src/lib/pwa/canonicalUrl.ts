export const SITE_ORIGIN = 'https://frenchpath.vercel.app';

/** Build the canonical absolute URL for a route pathname (normalizing `/200` SPA fallback to `/`). */
export function canonicalUrl(pathname: string): string {
	const clean = pathname.split(/[?#]/, 1)[0] ?? '/';
	const normalized =
		clean === '/200' || clean === '/200.html' ? '/' : clean.replace(/\/+$/, '') || '/';
	return normalized === '/' ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${normalized}`;
}
