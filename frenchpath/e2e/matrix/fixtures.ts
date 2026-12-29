import { test as base, expect, type Page } from '@playwright/test';
import { sha256Hex } from '../../src/lib/pwa/checksum.js';

export interface CspViolationRecord {
	directive: string;
	blockedURI: string;
}

export interface AllowlistOptions {
	consoleError?: RegExp;
	pageError?: RegExp;
	cspViolation?: RegExp;
}

export interface StrictGuard {
	attach(page: Page): Promise<void>;
	allow(rules: AllowlistOptions): void;
	registerSecret(secret: string): void;
	readCspViolations(page: Page): Promise<CspViolationRecord[]>;
	getExternalRequests(): string[];
}

const STACK_LEAK_RE = /\n\s+at\s+\S+\s+\(?https?:\/\/|svelte\.js:\d+:\d+/i;

function isAllowedOrigin(url: string): boolean {
	if (!/^(?:https?|wss?):\/\//i.test(url)) return true;
	try {
		const parsed = new URL(url);
		return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
	} catch {
		return false;
	}
}

export const test = base.extend<{ strictGuard: StrictGuard }>({
	strictGuard: [
		async ({ page }, use) => {
			const attachedPages = new Set<Page>();
			const pageErrors: string[] = [];
			const consoleErrors: string[] = [];
			const leakedSecrets: string[] = [];
			const stackLeaks: string[] = [];
			const externalRequests: string[] = [];
			const secrets: string[] = [];

			const allowedConsole: RegExp[] = [];
			const allowedPageError: RegExp[] = [];
			const allowedCsp: RegExp[] = [];

			const attach = async (target: Page) => {
				if (attachedPages.has(target)) return;
				attachedPages.add(target);

				await target.addInitScript(() => {
					const w = window as unknown as {
						__fpCspViolations?: { directive: string; blockedURI: string }[];
					};
					if (!Array.isArray(w.__fpCspViolations)) {
						w.__fpCspViolations = [];
					}
					document.addEventListener('securitypolicyviolation', (event) => {
						w.__fpCspViolations?.push({
							directive: event.violatedDirective || event.effectiveDirective || 'unknown',
							blockedURI: event.blockedURI || ''
						});
					});
				});

				target.on('pageerror', (err) => {
					const text = err.message || String(err);
					if (!allowedPageError.some((re) => re.test(text))) {
						pageErrors.push(text);
					}
				});

				target.on('console', (msg) => {
					const text = msg.text();
					for (const secret of secrets) {
						if (secret && text.includes(secret)) {
							leakedSecrets.push(`console.${msg.type()} leaked registered secret`);
						}
					}
					if (STACK_LEAK_RE.test(text) && !allowedConsole.some((re) => re.test(text))) {
						stackLeaks.push(`${msg.type()}: ${text.slice(0, 180)}`);
					}
					if (msg.type() === 'error') {
						if (!allowedConsole.some((re) => re.test(text))) {
							consoleErrors.push(text);
						}
					}
				});

				target.on('request', (req) => {
					const url = req.url();
					if (!isAllowedOrigin(url)) {
						externalRequests.push(`${req.method()} ${url}`);
					}
				});
			};

			const readCspViolations = async (target: Page): Promise<CspViolationRecord[]> => {
				if (target.isClosed()) return [];
				try {
					return await target.evaluate(() => {
						const w = window as unknown as {
							__fpCspViolations?: { directive: string; blockedURI: string }[];
						};
						return Array.isArray(w.__fpCspViolations) ? [...w.__fpCspViolations] : [];
					});
				} catch {
					return [];
				}
			};

			await attach(page);

			const guard: StrictGuard = {
				attach,
				allow(rules) {
					if (rules.consoleError) allowedConsole.push(rules.consoleError);
					if (rules.pageError) allowedPageError.push(rules.pageError);
					if (rules.cspViolation) allowedCsp.push(rules.cspViolation);
				},
				registerSecret(secret) {
					if (secret.length > 0) secrets.push(secret);
				},
				readCspViolations,
				getExternalRequests: () => [...externalRequests]
			};

			await use(guard);

			const unexpectedCsp: string[] = [];
			for (const p of attachedPages) {
				const violations = await readCspViolations(p);
				for (const v of violations) {
					const summary = `${v.directive} (${v.blockedURI || 'inline'})`;
					if (!allowedCsp.some((re) => re.test(summary))) {
						unexpectedCsp.push(summary);
					}
				}
			}

			expect(externalRequests, 'Zero non-localhost network requests allowed').toEqual([]);
			expect(leakedSecrets, 'Zero secrets may appear in browser console output').toEqual([]);
			expect(stackLeaks, 'Production build must not leak internal stack traces to console').toEqual(
				[]
			);
			expect(unexpectedCsp, 'Zero unexpected Content-Security-Policy violations').toEqual([]);
			expect(pageErrors, 'Zero uncaught pageerror exceptions').toEqual([]);
			expect(consoleErrors, 'Zero unexpected console.error logs').toEqual([]);
		},
		{ auto: true }
	]
});

export { expect };

export interface FullIdbSnapshot {
	version: number;
	storeNames: string[];
	settings: Record<string, unknown> | undefined;
	progress: Record<string, unknown>[];
	srsCards: Record<string, unknown>[];
	reviewLog: Record<string, unknown>[];
	streak: Record<string, unknown>[];
	stats: Record<string, unknown>[];
	skillProfile: Record<string, unknown>[];
	assessments: Record<string, unknown>[];
	mistakes: Record<string, unknown>[];
	practiceProgress: Record<string, unknown>[];
}

export async function readFullIdbState(page: Page): Promise<FullIdbSnapshot> {
	return page.evaluate(async () => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const req = indexedDB.open('frenchpath');
			req.onerror = () => reject(req.error);
			req.onsuccess = () => resolve(req.result);
		});
		const storeNames = Array.from(db.objectStoreNames).sort();
		const readAll = (name: string) =>
			storeNames.includes(name)
				? new Promise<Record<string, unknown>[]>((resolve, reject) => {
						const req = db.transaction(name, 'readonly').objectStore(name).getAll();
						req.onsuccess = () => resolve(req.result as Record<string, unknown>[]);
						req.onerror = () => reject(req.error);
					})
				: Promise.resolve([]);
		const readSettings = () =>
			storeNames.includes('settings')
				? new Promise<Record<string, unknown> | undefined>((resolve, reject) => {
						const req = db.transaction('settings', 'readonly').objectStore('settings').get('app');
						req.onsuccess = () => resolve(req.result as Record<string, unknown> | undefined);
						req.onerror = () => reject(req.error);
					})
				: Promise.resolve(undefined);

		const [
			settings,
			progress,
			srsCards,
			reviewLog,
			streak,
			stats,
			skillProfile,
			assessments,
			mistakes,
			practiceProgress
		] = await Promise.all([
			readSettings(),
			readAll('progress'),
			readAll('srsCards'),
			readAll('reviewLog'),
			readAll('streak'),
			readAll('stats'),
			readAll('skillProfile'),
			readAll('assessments'),
			readAll('mistakes'),
			readAll('practiceProgress')
		]);
		const version = db.version;
		db.close();
		return {
			version,
			storeNames,
			settings,
			progress,
			srsCards,
			reviewLog,
			streak,
			stats,
			skillProfile,
			assessments,
			mistakes,
			practiceProgress
		};
	});
}

/**
 * Seeds a genuine version-1 FrenchPath database (7 original stores, pre-assessments,
 * legacy settings shape) on the current origin so booting the app proves live
 * Chromium onupgradeneeded migration from v1 -> v2.
 */
export async function seedV1LegacyDatabase(page: Page, todayDateKey: string): Promise<void> {
	await page.evaluate(async (today) => {
		await new Promise<void>((resolve, reject) => {
			const del = indexedDB.deleteDatabase('frenchpath');
			del.onsuccess = () => resolve();
			del.onerror = () => reject(del.error);
			del.onblocked = () => resolve();
		});

		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const req = indexedDB.open('frenchpath', 1);
			req.onerror = () => reject(req.error);
			req.onupgradeneeded = () => {
				const d = req.result;
				d.createObjectStore('settings');
				d.createObjectStore('progress', { keyPath: 'lessonId' });
				const srs = d.createObjectStore('srsCards', { keyPath: 'cardId' });
				srs.createIndex('due', 'due');
				srs.createIndex('cefrLevel', 'cefrLevel');
				srs.createIndex('skill', 'skill');
				const log = d.createObjectStore('reviewLog', { keyPath: 'id', autoIncrement: true });
				log.createIndex('cardId', 'cardId');
				log.createIndex('ts', 'ts');
				d.createObjectStore('streak', { keyPath: 'id' });
				d.createObjectStore('stats', { keyPath: 'date' });
				d.createObjectStore('skillProfile', { keyPath: 'skill' });
			};
			req.onsuccess = () => resolve(req.result);
		});

		const now = Date.now();
		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction(
				['settings', 'progress', 'srsCards', 'reviewLog', 'streak', 'stats', 'skillProfile'],
				'readwrite'
			);
			tx.objectStore('settings').put(
				{
					uiLanguage: 'en',
					targetRetention: 0.9,
					dailyGoalXp: 50,
					ttsVoice: null,
					audioSpeed: 1,
					theme: 'light',
					reduceMotion: true,
					persistGranted: false,
					onboarded: true,
					nativeLanguage: 'hi'
				},
				'app'
			);
			tx.objectStore('progress').put({
				lessonId: 'a1-unit-01',
				status: 'completed',
				score: 90,
				attempts: 1,
				lastVisited: now,
				cefrLevel: 'A1'
			});
			tx.objectStore('srsCards').put({
				cardId: 'a1-unit-01:a1-greet-bonjour',
				contentId: 'a1-greet-bonjour',
				cefrLevel: 'A1',
				skill: 'spokenInteraction',
				due: new Date(now + 86_400_000),
				stability: 2.5,
				difficulty: 5,
				elapsed_days: 0,
				scheduled_days: 1,
				learning_steps: 0,
				reps: 1,
				lapses: 0,
				state: 2,
				last_review: new Date(now),
				schedulerVersion: '5.2.3'
			});
			tx.objectStore('reviewLog').add({
				cardId: 'a1-unit-01:a1-greet-bonjour',
				grade: 3,
				state: 2,
				stability: 2.5,
				difficulty: 5,
				elapsedDays: 0,
				scheduledDays: 1,
				reviewDurationMs: 1200,
				ts: now
			});
			tx.objectStore('streak').put({
				id: 'streak',
				currentStreak: 4,
				longestStreak: 4,
				lastActiveDate: today,
				freezesAvailable: 1,
				freezesUsed: 0
			});
			tx.objectStore('stats').put({
				date: today,
				xp: 50,
				lessonsCompleted: 1,
				reviewsDone: 1,
				minutes: 5
			});
			tx.objectStore('skillProfile').put({
				skill: 'reading',
				estimatedLevel: 'A1',
				updatedAt: now
			});
			tx.oncomplete = () => {
				db.close();
				resolve();
			};
			tx.onerror = () => reject(tx.error);
		});
	}, todayDateKey);
}

/** Returns a local YYYY-MM-DD key matching src/lib/utils/date.ts `todayKey()`. */
export function localDayKey(offsetDays = 0): string {
	const d = new Date();
	d.setDate(d.getDate() + offsetDays);
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	return `${y}-${m}-${day}`;
}

/**
 * Recomputes a valid SHA-256 backup envelope checksum over `payload` so negative
 * schema/security tests pass the checksum gate and exercise Zod/domain guards.
 */
export async function buildSignedBackupJson(
	payload: Record<string, unknown>,
	overrides: Record<string, unknown> = {}
): Promise<string> {
	const checksum = await sha256Hex(JSON.stringify(payload));
	return JSON.stringify({
		schemaVersion: 4,
		exportedAt: new Date().toISOString(),
		checksum,
		payload,
		...overrides
	});
}

/**
 * Dispatches a synthetic oversized File onto a file input without serializing
 * 50-75 MB across Playwright IPC.
 */
export async function dispatchOversizedFile(
	page: Page,
	inputTestId: string,
	filename: string,
	declaredBytes: number
): Promise<void> {
	await page.evaluate(
		({ testId, name, size }) => {
			const input = document.querySelector<HTMLInputElement>(`[data-testid="${testId}"]`);
			if (!input) throw new Error(`Missing file input: ${testId}`);
			const file = new File(['{}'], name, { type: 'application/json' });
			Object.defineProperty(file, 'size', { value: size, configurable: true });
			const dt = new DataTransfer();
			dt.items.add(file);
			Object.defineProperty(input, 'files', { value: dt.files, configurable: true });
			input.dispatchEvent(new Event('change', { bubbles: true }));
		},
		{ testId: inputTestId, name: filename, size: declaredBytes }
	);
}

/**
 * Seeds `count` valid multi-prefix reviewLog entries across several cards plus
 * one due card so completing one more review crosses the 500-review FSRS
 * Web Worker optimization threshold.
 */
export async function seedReviewHistoryForOptimizer(
	page: Page,
	count: number,
	cardIds: string[]
): Promise<void> {
	await page.evaluate(
		async ({ total, ids }) => {
			const db = await new Promise<IDBDatabase>((resolve, reject) => {
				const req = indexedDB.open('frenchpath');
				req.onerror = () => reject(req.error);
				req.onsuccess = () => resolve(req.result);
			});

			const dayMs = 86_400_000;
			const startTs = Date.now() - 45 * dayMs;

			await new Promise<void>((resolve, reject) => {
				const tx = db.transaction(['reviewLog', 'srsCards', 'settings'], 'readwrite');
				const logStore = tx.objectStore('reviewLog');
				const cardStore = tx.objectStore('srsCards');
				const settingsStore = tx.objectStore('settings');

				for (let i = 0; i < total; i++) {
					const cardId = ids[i % ids.length]!;
					const step = Math.floor(i / ids.length);
					const grade = step % 7 === 3 ? 1 : step % 5 === 2 ? 2 : step % 4 === 1 ? 4 : 3;
					logStore.add({
						cardId,
						grade,
						state: step === 0 ? 0 : 2,
						stability: Math.max(1, step + 1),
						difficulty: 5,
						elapsedDays: step === 0 ? 0 : Math.min(14, step),
						scheduledDays: Math.min(30, step + 1),
						reviewDurationMs: 1800,
						ts: startTs + step * dayMs + (i % ids.length) * 1000
					});
				}

				const firstCardId = ids[0]!;
				const firstContentId = firstCardId.includes(':')
					? firstCardId.slice(firstCardId.indexOf(':') + 1)
					: firstCardId;
				// Keep the first card due right now so /review has exactly one quick card to grade.
				cardStore.put({
					cardId: firstCardId,
					contentId: firstContentId,
					cefrLevel: 'A1',
					skill: 'spokenInteraction',
					due: new Date(Date.now() - 60_000),
					stability: 1.5,
					difficulty: 5,
					elapsed_days: 1,
					scheduled_days: 1,
					learning_steps: 0,
					reps: 3,
					lapses: 0,
					state: 2,
					last_review: new Date(Date.now() - dayMs),
					schedulerVersion: '5.2.3'
				});

				const getReq = settingsStore.get('app');
				getReq.onsuccess = () => {
					const cur = (getReq.result as Record<string, unknown> | undefined) ?? {};
					settingsStore.put(
						{
							...cur,
							fsrsWeights: null,
							fsrsOptimizedAt: null,
							fsrsOptimizedReviewCount: 0
						},
						'app'
					);
				};

				tx.oncomplete = () => {
					db.close();
					resolve();
				};
				tx.onerror = () => reject(tx.error);
			});
		},
		{ total: count, ids: cardIds }
	);
}
