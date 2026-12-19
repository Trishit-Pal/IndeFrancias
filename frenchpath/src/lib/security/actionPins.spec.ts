import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { findUnpinnedActions } from '../../../scripts/lib/actionPins.mjs';

const WORKFLOWS = resolve(import.meta.dirname, '../../../../.github/workflows');
const SHA = '3d3c42e5aac5ba805825da76410c181273ba90b1';

describe('findUnpinnedActions', () => {
	it('accepts a full commit SHA, with or without a trailing comment', () => {
		const yaml = `steps:\n  - uses: actions/checkout@${SHA} # v7.0.1\n  - uses: actions/setup-node@${SHA}\n`;
		expect(findUnpinnedActions(yaml)).toEqual([]);
	});

	it.each(['v4', 'main', '3d3c42e', 'v4.1.0'])('flags a tag or short ref: @%s', (ref) => {
		expect(findUnpinnedActions(`  - uses: actions/checkout@${ref}\n`)).toEqual([
			{ line: 1, ref: `actions/checkout@${ref}` }
		]);
	});

	it('flags a reference with no @ at all', () => {
		expect(findUnpinnedActions('      uses: owner/repo\n')).toHaveLength(1);
	});

	it('flags a 40-character non-hex ref and an uppercase SHA', () => {
		expect(findUnpinnedActions(`uses: a/b@${'g'.repeat(40)}\n`)).toHaveLength(1);
		expect(findUnpinnedActions(`uses: a/b@${SHA.toUpperCase()}\n`)).toHaveLength(1);
	});

	it('ignores local actions, docker images and prose that merely mentions uses', () => {
		const yaml = [
			'  - uses: ./.github/actions/setup',
			'  - uses: docker://alpine:3.20',
			'  # uses: actions/checkout@v4 is not pinned (comment)',
			'      run: echo "uses: x/y@v1"'
		].join('\n');
		expect(findUnpinnedActions(yaml)).toEqual([]);
	});

	it('reports the 1-based line of each offender', () => {
		const yaml = `a: 1\n- uses: x/y@v1\nb: 2\n- uses: p/q@main\n`;
		expect(findUnpinnedActions(yaml).map((f) => f.line)).toEqual([2, 4]);
	});
});

describe('repository workflows', () => {
	const files = readdirSync(WORKFLOWS).filter((f) => /\.ya?ml$/.test(f));

	it('has workflows to check', () => {
		expect(files).toContain('ci.yml');
		expect(files).toContain('security-audit.yml');
	});

	it.each(files)('%s pins every action to a full commit SHA', (file) => {
		expect(findUnpinnedActions(readFileSync(resolve(WORKFLOWS, file), 'utf8'))).toEqual([]);
	});

	it('security-audit.yml is read-only, scheduled weekly, and every job has a timeout', () => {
		const yaml = readFileSync(resolve(WORKFLOWS, 'security-audit.yml'), 'utf8');
		expect(yaml).toMatch(/^permissions:\s*\n\s+contents: read\s*$/m);
		expect(yaml).toMatch(/cron: '0 6 \* \* 1'/);
		expect(yaml).toContain('workflow_dispatch');
		const jobs = yaml.split(/^jobs:\s*$/m)[1] ?? '';
		const jobCount = (jobs.match(/^ {2}[a-z][\w-]*:\s*$/gm) ?? []).length;
		const timeouts = (jobs.match(/^ {4}timeout-minutes: \d+/gm) ?? []).length;
		expect(jobCount).toBeGreaterThan(0);
		expect(timeouts).toBe(jobCount);
		// Findings are reported, never written back.
		expect(yaml).not.toMatch(/git (commit|push)|contents: write|pull-requests: write/);
	});
});
