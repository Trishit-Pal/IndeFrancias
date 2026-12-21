import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import capacitorConfig from '../../../capacitor.config';

// Locks the native shells' privilege surface. A new Tauri permission or a loosened WebView
// setting should be a deliberate, reviewed change that edits this file, never a side effect.
const ROOT = resolve(import.meta.dirname, '../../..');

function readJson<T>(relativePath: string): T {
	return JSON.parse(readFileSync(resolve(ROOT, relativePath), 'utf8')) as T;
}

function cspDirectives(csp: string): Map<string, string[]> {
	const map = new Map<string, string[]>();
	for (const part of csp.split(';')) {
		const [name, ...sources] = part.trim().split(/\s+/).filter(Boolean);
		if (name) map.set(name, sources);
	}
	return map;
}

describe('Tauri desktop sandbox', () => {
	it('has exactly one capability file, granting only core:default', () => {
		const files = readdirSync(resolve(ROOT, 'src-tauri/capabilities'));
		expect(files).toEqual(['default.json']);
		const capability = readJson<{ permissions: unknown[]; windows?: string[] }>(
			'src-tauri/capabilities/default.json'
		);
		// No fs, shell, http, dialog or opener grants — and no scoped objects smuggled in.
		expect(capability.permissions).toEqual(['core:default']);
		expect(capability.windows).toEqual(['main']);
	});

	it('does not expose the Tauri API on window', () => {
		const config = readJson<{ app?: { withGlobalTauri?: boolean } }>('src-tauri/tauri.conf.json');
		expect(config.app?.withGlobalTauri ?? false).toBe(false);
	});

	it('ships a CSP that blocks embedding, plugins and foreign form posts', () => {
		const config = readJson<{ app: { security: { csp: string } } }>('src-tauri/tauri.conf.json');
		const csp = cspDirectives(config.app.security.csp);
		expect(csp.get('frame-src')).toEqual(["'none'"]);
		expect(csp.get('form-action')).toEqual(["'self'"]);
		expect(csp.get('object-src')).toEqual(["'none'"]);
		expect(csp.get('frame-ancestors')).toEqual(["'none'"]);
		expect(csp.get('default-src')).toEqual(["'self'"]);
	});

	it('does not open a remote origin in the webview', () => {
		const config = readJson<{ app: { security: { csp: string } } }>('src-tauri/tauri.conf.json');
		const origins = [...cspDirectives(config.app.security.csp).values()]
			.flat()
			.filter((source) => /^https?:\/\//.test(source));
		// The IPC bridge is the single sanctioned http origin.
		expect(origins).toEqual(['http://ipc.localhost']);
	});
});

describe('Capacitor mobile sandbox', () => {
	const config = capacitorConfig as {
		server?: {
			url?: string;
			cleartext?: boolean;
			allowNavigation?: string[];
			androidScheme?: string;
		};
		android?: { allowMixedContent?: boolean; webContentsDebuggingEnabled?: boolean };
		ios?: Record<string, unknown>;
	};

	it('forbids mixed content', () => {
		expect(config.android?.allowMixedContent ?? false).toBe(false);
	});

	it('forbids cleartext traffic and a remote server URL', () => {
		expect(config.server?.cleartext ?? false).toBe(false);
		expect(config.server?.url).toBeUndefined();
	});

	it('allows no external navigation hosts', () => {
		expect(config.server?.allowNavigation ?? []).toEqual([]);
	});

	it('keeps WebView debugging off in the shipped config', () => {
		expect(config.android?.webContentsDebuggingEnabled ?? false).toBe(false);
	});

	it('serves the bundled build, not a remote page', () => {
		expect(capacitorConfig.webDir).toBe('build');
	});
});
