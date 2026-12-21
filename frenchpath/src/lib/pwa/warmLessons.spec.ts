import { describe, it, expect, vi, afterEach } from 'vitest';
import { warmDeferredLessons } from './warmLessons';

function stubEnv(options: {
	controller?: object | null;
	waiting?: object | null;
	installing?: object | null;
	onLine?: boolean;
	saveData?: boolean;
	deferredUrls?: unknown;
	alreadyCached?: string[];
}) {
	const fetchMock = vi.fn().mockResolvedValue({
		ok: true,
		json: async () => options.deferredUrls ?? ['/_app/immutable/chunks/b1u1.js']
	});
	const added: string[] = [];
	const cachedSet = new Set(options.alreadyCached ?? []);
	const cache = {
		match: vi.fn(async (url: string) => (cachedSet.has(url) ? ({} as Response) : undefined)),
		add: vi.fn(async (url: string) => {
			added.push(url);
		})
	};
	const cachesMock = {
		open: vi.fn(async () => cache)
	};
	const registration = {
		installing: options.installing ?? null,
		waiting: options.waiting ?? null,
		active: {}
	};
	vi.stubGlobal('fetch', fetchMock);
	vi.stubGlobal('caches', cachesMock);
	vi.stubGlobal('navigator', {
		onLine: options.onLine ?? true,
		connection: { saveData: options.saveData ?? false },
		serviceWorker: {
			controller: options.controller === undefined ? {} : options.controller,
			ready: Promise.resolve(registration)
		}
	});
	return { fetchMock, cachesMock, cache, added };
}

describe('warmDeferredLessons', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('skips warming on first visit before a service worker controls the tab', async () => {
		const { fetchMock } = stubEnv({ controller: null });
		await warmDeferredLessons();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('skips warming while a new service worker is waiting or installing (prevents chunk-cache thrash)', async () => {
		const waitingEnv = stubEnv({ waiting: {} });
		await warmDeferredLessons();
		expect(waitingEnv.fetchMock).not.toHaveBeenCalled();

		const installingEnv = stubEnv({ installing: {} });
		await warmDeferredLessons();
		expect(installingEnv.fetchMock).not.toHaveBeenCalled();
	});

	it('warms missing immutable chunks into frenchpath-lessons when controlled and idle', async () => {
		const { cachesMock, added } = stubEnv({
			deferredUrls: [
				'/_app/immutable/chunks/b1u1.js',
				'/_app/immutable/chunks/c1u1.js',
				'/not-immutable.js'
			],
			alreadyCached: ['/_app/immutable/chunks/b1u1.js']
		});
		await warmDeferredLessons();
		expect(cachesMock.open).toHaveBeenCalledWith('frenchpath-lessons');
		expect(added).toEqual(['/_app/immutable/chunks/c1u1.js']);
	});
});
