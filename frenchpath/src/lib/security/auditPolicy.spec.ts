import { describe, expect, it } from 'vitest';
import {
	extractGhsaId,
	findBlockingAdvisories,
	findServerSurfaceFiles
} from '../../../scripts/lib/auditPolicy.mjs';

describe('auditPolicy', () => {
	it('extracts normalized GHSA identifiers from advisory URLs', () => {
		expect(extractGhsaId('https://github.com/advisories/GHSA-3r8g-jcqq-3p5j')).toBe(
			'GHSA-3R8G-JCQQ-3P5J'
		);
		expect(extractGhsaId('https://example.com/no-ghsa')).toBeNull();
	});

	it('allows the documented server-only SvelteKit advisory only when no server surface exists', () => {
		const report = {
			vulnerabilities: {
				'@sveltejs/kit': {
					severity: 'high',
					via: [
						{
							url: 'https://github.com/advisories/GHSA-3r8g-jcqq-3p5j',
							severity: 'high',
							title: 'Remote functions form DoS'
						}
					]
				},
				'@sveltejs/adapter-static': {
					severity: 'high',
					via: ['@sveltejs/kit']
				}
			}
		};

		expect(findBlockingAdvisories(report, { hasServerSurface: false })).toEqual([]);
		expect(findBlockingAdvisories(report, { hasServerSurface: true })).toHaveLength(1);
	});

	it('blocks any unallowlisted high or critical advisory in devDependencies or dependencies', () => {
		const report = {
			vulnerabilities: {
				svelte: {
					severity: 'high',
					via: [
						{
							url: 'https://github.com/advisories/GHSA-aaaa-bbbb-cccc',
							severity: 'high',
							title: 'Hypothetical client XSS'
						}
					]
				},
				'cross-spawn': {
					severity: 'critical',
					via: [
						{
							url: 'https://github.com/advisories/GHSA-ghv9-86vm-4v8m',
							severity: 'critical',
							title: 'Command injection'
						}
					]
				}
			}
		};

		const findings = findBlockingAdvisories(report, { hasServerSurface: false });
		expect(findings.map((f) => f.packageName)).toEqual(['svelte', 'cross-spawn']);
	});

	it('fails closed when a high vulnerability lacks a known direct or transitive target', () => {
		const report = {
			vulnerabilities: {
				mystery: {
					severity: 'high',
					via: ['missing-package']
				}
			}
		};

		expect(findBlockingAdvisories(report)).toHaveLength(1);
	});

	it('detects server routes, remote functions, and edge middleware that invalidate the static-SPA allowlist', () => {
		expect(
			findServerSurfaceFiles([
				'routes/+page.svelte',
				'routes/api/+server.ts',
				'routes/form/+page.server.ts',
				'lib/rpc/data.remote.ts',
				'middleware.ts',
				'src/proxy.ts'
			])
		).toEqual([
			'routes/api/+server.ts',
			'routes/form/+page.server.ts',
			'lib/rpc/data.remote.ts',
			'middleware.ts',
			'src/proxy.ts'
		]);
	});
});
