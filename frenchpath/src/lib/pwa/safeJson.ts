// JSON.parse for files the user (or someone who handed them a file) controls.
// JSON.parse never pollutes Object.prototype itself, but later code spreads and merges
// parsed objects; dropping the dangerous keys at parse time keeps every downstream
// `{ ...old }` or deep merge safe without each one having to remember.
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** Parses JSON, discarding any own `__proto__`, `constructor` or `prototype` key at any depth. Throws like JSON.parse on bad syntax. */
export function parseUntrustedJson(json: string): unknown {
	return JSON.parse(json, (key, value: unknown) => (FORBIDDEN_KEYS.has(key) ? undefined : value));
}
