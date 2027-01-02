<script lang="ts">
	import { onMount } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { afterNavigate, onNavigate } from '$app/navigation';
	import { pwaInfo } from 'virtual:pwa-info';
	import { page } from '$app/state';
	import InfoBanner from '$lib/components/InfoBanner.svelte';
	import UpdateToast from '$lib/components/UpdateToast.svelte';
	import AppNav from '$lib/shell/AppNav.svelte';
	import { isSessionRoute } from '$lib/pwa/updatePrompt';
	import { shellChrome, refreshDueCount } from '$lib/shell/chrome.svelte';
	import { formatNavBadgeCount } from '$lib/shell/dueBadge';
	import { initViewportObserver } from '$lib/platform/viewport.svelte';
	import { installState } from '$lib/pwa/installState.svelte';
	import type { IconName } from '$lib/components/icons';
	import { LANGUAGES } from '$lib/i18n/languages';
	import * as m from '$lib/paraglide/messages';
	import { getLocale } from '$lib/paraglide/runtime';
	import { network } from '$lib/stores/online.svelte';
	import {
		settingsRepo,
		onDatabaseNotice,
		DatabaseNewerError,
		isStorageQuotaError,
		isStorageUnavailableError,
		type DatabaseNoticeKind
	} from '$lib/db';
	import { countDue } from '$lib/srs/queue';
	import {
		shouldNotify,
		revisionNotificationBody,
		readLastNotifiedDay,
		writeLastNotifiedDay,
		showLocalNotification
	} from '$lib/pwa/revisionNotify';
	import { todayKey } from '$lib/utils/date';
	import { applyTheme, isDarkTheme, THEME_STORAGE_KEY, watchSystemTheme } from '$lib/theme/apply';
	import { ONBOARDED_HINT_KEY } from '$lib/pwa/settingsMirrors';
	import { warmDeferredLessons } from '$lib/pwa/warmLessons';
	import { canonicalUrl } from '$lib/pwa/canonicalUrl';
	import { localStorageKey as PARAGLIDE_LOCALE_KEY } from '$lib/paraglide/runtime';
	import { configureTts } from '$lib/audio/tts';
	import { isNativePlatform, isDesktopPlatform } from '$lib/platform';
	import { initNativeShell, syncNativeStatusBar } from '$lib/platform/shell';
	import { showRevisionNotification } from '$lib/platform/notifications';
	// Self-hosted fonts — served from origin to satisfy the strict
	// `default-src 'self'` CSP and keep the app fully offline-capable.
	// (Loading them from Google's CDN is blocked by CSP and breaks offline.)
	import '@fontsource-variable/newsreader/wght.css';
	import '@fontsource-variable/newsreader/wght-italic.css';
	import '@fontsource-variable/plus-jakarta-sans/wght.css';
	import '@fontsource/dm-mono/400.css';
	import '@fontsource/dm-mono/500.css';
	import '@fontsource/tiro-devanagari-hindi/400.css';
	import './layout.css';
	import favicon from '$lib/assets/favicon.svg';

	let { children } = $props();

	const webManifestLink = pwaInfo ? pwaInfo.webManifest.linkTag : '';

	// `as const` keeps each href a string-literal type so resolve() below
	// (which requires a known route literal) stays type-safe.
	const tabs = [
		{ href: '/', label: m.nav_learn, icon: 'learn' as IconName },
		{ href: '/review', label: m.nav_review, icon: 'review' as IconName },
		{ href: '/practice', label: m.nav_practice, icon: 'practice' as IconName },
		{ href: '/progress', label: m.nav_progress, icon: 'progress' as IconName },
		{ href: '/settings', label: m.nav_settings, icon: 'settings' as IconName }
	] as const;
	const path = $derived(page.url.pathname);
	const currentCanonical = $derived(canonicalUrl(path));
	// Lesson, review, placement, and active dialogue scripts keep in-screen controls.
	// Onboarding sets shellChrome.hideNav from the home page.
	const hideNav = $derived(
		shellChrome.hideNav ||
			(page.route.id?.startsWith('/learn/') ?? false) ||
			page.route.id === '/review' ||
			page.route.id === '/placement' ||
			(page.route.id?.startsWith('/practice/dialogues/') ?? false)
	);
	const reviewBadge = $derived(formatNavBadgeCount(shellChrome.dueCount));

	// Cross-fade between routes. Skipped under reduced motion (in-app setting OR
	// OS preference), and a no-op when the browser lacks View Transitions
	// (Safari < 18, older WebViews).
	onNavigate((navigation) => {
		if (document.documentElement.classList.contains('reduce-motion')) return;
		if (prefersReducedMotion.current) return;
		if (!document.startViewTransition) return;
		return new Promise((resolve) => {
			document.startViewTransition(async () => {
				resolve();
				await navigation.complete;
			});
		});
	});

	// Route changes: move focus to the content region and announce the new page
	// title, so keyboard and screen-reader users don't land on a stale spot.
	let routeAnnouncement = $state('');
	afterNavigate((navigation) => {
		void refreshDueCount();
		if (!navigation.from) return; // initial load: leave the browser's focus alone
		document.getElementById('main')?.focus({ preventScroll: true });
		routeAnnouncement = document.title;
	});

	async function syncTheme(cachedSettings?: import('$lib/db/schema').Settings) {
		const settings = cachedSettings ?? (await settingsRepo.getSettings());
		applyTheme(settings.theme);
		if (isNativePlatform()) void syncNativeStatusBar(isDarkTheme(settings.theme));
	}

	// Any promise that rejected with nobody awaiting it (a write, a fetch, a library). Shown, never
	// auto-reloaded. No preventDefault(): the browser keeps logging it for dev tooling.
	let unexpectedError = $state(false);

	// The database is newer than this tab's code (reload to fix), or an upgrade is waiting on
	// another tab. Never reloads by itself: only the button does.
	let dbNotice = $state<Exclude<DatabaseNoticeKind, 'ready'> | null>(null);

	// A new service worker is waiting. The learner decides when to reload (SPEC invariant 6).
	let updateReady = $state(false);
	// Held during a lesson, checkpoint, exam or review: Update reloads the page, and those
	// screens keep their state in memory. The prompt appears on the next screen instead.
	const showUpdatePrompt = $derived(
		updateReady && !isSessionRoute(page.route.id) && !shellChrome.holdUpdateForActiveDrill
	);
	let updateSW: ((reloadPage?: boolean) => Promise<void>) | undefined;
	let updateRequested = false; // this tab clicked Update
	let workerSwapped = false; // the new worker already took over (Update clicked in another tab)

	function applyUpdate() {
		updateRequested = true;
		if (workerSwapped) location.reload();
		else void updateSW?.(true);
	}

	onMount(() => {
		let cleanup: (() => void) | undefined;
		const stopViewport = initViewportObserver();
		const stopInstall = installState.init();

		let notifying = false; // overlapping visibilitychange events must not double-notify

		async function maybeNotifyRevision() {
			if (notifying) return;
			if (typeof document === 'undefined' || document.visibilityState !== 'visible') return;
			notifying = true;
			try {
				const settings = await settingsRepo.getSettings();
				const due = await countDue();
				shellChrome.dueCount = due;
				const today = todayKey();
				if (!shouldNotify(due, settings, readLastNotifiedDay(), today)) return;
				let shown = false; // nothing shown (no permission): do not use up today's reminder
				if (isNativePlatform()) {
					await showRevisionNotification(m.revision_notify_title(), revisionNotificationBody(due));
					shown = true;
				} else if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
					shown = await showLocalNotification(m.revision_notify_title(), {
						body: revisionNotificationBody(due),
						tag: 'frenchpath-revision'
					});
				}
				if (shown) writeLastNotifiedDay(today);
			} catch {
				// ponytail: a reminder is a nicety; its failure must never raise the global error banner.
			} finally {
				notifying = false;
			}
		}

		let disposed = false;
		let swIdleHandle: number | ReturnType<typeof setTimeout> | null = null;
		const usedIdleCallback = typeof window.requestIdleCallback === 'function';

		const startServiceWorker = () => {
			if (disposed || isNativePlatform() || isDesktopPlatform()) return;
			void import('virtual:pwa-register').then(({ registerSW }) => {
				if (disposed) return;
				updateSW = registerSW({
					immediate: true,
					onNeedRefresh: () => (updateReady = true),
					// Replaces the plugin's default window.location.reload() on takeover, which
					// would also reload every other open tab mid-lesson.
					onNeedReload: () => {
						workerSwapped = true;
						if (updateRequested) location.reload();
					}
				});
				if (usedIdleCallback) {
					window.requestIdleCallback(() => void warmDeferredLessons(), { timeout: 4000 });
				} else {
					setTimeout(() => void warmDeferredLessons(), 1500);
				}
			});
		};

		void (async () => {
			if (isNativePlatform()) void initNativeShell();
			// Defer SW registration off the hydration/LCP frame so mobile 4G first paint stays fast.
			if (!isNativePlatform() && !isDesktopPlatform()) {
				if (usedIdleCallback) {
					swIdleHandle = window.requestIdleCallback(startServiceWorker, { timeout: 1500 });
				} else {
					swIdleHandle = setTimeout(startServiceWorker, 400);
				}
			}

			const settings = await settingsRepo.getSettings();
			if (disposed) return;
			document.documentElement.classList.toggle('reduce-motion', settings.reduceMotion);
			// The language actually rendered, not the saved setting: on a first visit Paraglide
			// renders the browser's preferred language while the saved setting is still `en`.
			document.documentElement.lang = LANGUAGES[getLocale()].htmlLang;
			configureTts(settings.ttsVoice, settings.audioSpeed);
			await syncTheme(settings);
			if (settings.onboarded) void refreshDueCount();
			cleanup = watchSystemTheme(() => void syncTheme());
		})();

		const onVisibility = () => void maybeNotifyRevision();
		document.addEventListener('visibilitychange', onVisibility);
		const onStorage = (event: StorageEvent) => {
			if (event.key === null || event.key === THEME_STORAGE_KEY) {
				void syncTheme();
			}
			if (
				event.key === null ||
				event.key === ONBOARDED_HINT_KEY ||
				event.key === PARAGLIDE_LOCALE_KEY
			) {
				void refreshDueCount();
			}
		};
		window.addEventListener('storage', onStorage);
		// DatabaseNewerError, storage-quota, and restricted-storage errors already have dedicated notices.
		const onUnhandledRejection = (event: PromiseRejectionEvent) => {
			if (event.reason instanceof DatabaseNewerError) return;
			if (isStorageQuotaError(event.reason)) {
				dbNotice = 'quota';
				return;
			}
			if (isStorageUnavailableError(event.reason)) {
				dbNotice = 'unavailable';
				return;
			}
			unexpectedError = true;
		};
		window.addEventListener('unhandledrejection', onUnhandledRejection);
		const offDatabaseNotice = onDatabaseNotice((kind) => {
			// 'ready' only ends the wait it announced; a 'newer' banner still needs its reload.
			if (kind !== 'ready') dbNotice = kind;
			else if (dbNotice === 'blocked') dbNotice = null;
		});

		return () => {
			disposed = true;
			if (swIdleHandle !== null) {
				if (usedIdleCallback) window.cancelIdleCallback(swIdleHandle as number);
				else clearTimeout(swIdleHandle);
			}
			stopViewport();
			stopInstall();
			cleanup?.();
			offDatabaseNotice();
			window.removeEventListener('unhandledrejection', onUnhandledRejection);
			window.removeEventListener('storage', onStorage);
			document.removeEventListener('visibilitychange', onVisibility);
		};
	});

	function tabActive(href: string): boolean {
		if (href === '/') {
			return path === '/' || path.startsWith('/checkpoint/') || path.startsWith('/exam/');
		}
		if (href === '/practice') {
			return path.startsWith('/practice') || path.startsWith('/lexicon');
		}
		if (href === '/settings') {
			return path.startsWith('/settings') || path.startsWith('/privacy');
		}
		return path.startsWith(href);
	}
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<link rel="apple-touch-icon" href="/apple-touch-icon-180x180.png" />
	<meta
		name="description"
		content="Offline-first French learning for Indian learners (A1–C1) with spaced repetition. No account needed."
	/>
	<link rel="canonical" href={currentCanonical} />
	<meta property="og:title" content="FrenchPath — Learn French" />
	<meta
		property="og:description"
		content="Offline-first French PWA with Hindi/English bridges. Your progress stays on your device."
	/>
	<meta property="og:type" content="website" />
	<meta property="og:url" content={currentCanonical} />
	<meta property="og:image" content="https://frenchpath.vercel.app/og-card.png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta
		property="og:image:alt"
		content="FrenchPath — Offline-first French A1 to C1 learning PWA for Indian learners"
	/>
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content="FrenchPath — Learn French" />
	<meta
		name="twitter:description"
		content="Offline-first French PWA with Indian language bridges and FSRS spaced repetition."
	/>
	<meta name="twitter:image" content="https://frenchpath.vercel.app/og-card.png" />
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- trusted build-time string -->
	{@html webManifestLink}
</svelte:head>

<div
	class="fp-app-shell flex min-h-dvh flex-col bg-background text-foreground"
	data-offline={!network.online || undefined}
	data-hide-nav={hideNav || undefined}
>
	<a
		href="#main"
		class="btn-secondary sr-only bg-card focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
	>
		{m.skip_to_content()}
	</a>
	<div role="status" aria-live="polite" class="sr-only">{routeAnnouncement}</div>

	{#if !hideNav}
		<AppNav {tabs} {tabActive} {reviewBadge} dueCount={shellChrome.dueCount} />
	{/if}

	<div class="fp-shell-body flex flex-1 flex-col">
		{#if !network.online}
			<div
				class="fp-offline-banner border-b border-saffron/40 bg-saffron/15 py-1.5 text-center text-xs font-medium text-saffron-text"
				role="status"
				data-testid="offline-banner"
			>
				{m.offline_banner()}
			</div>
		{/if}

		{#if dbNotice}
			<div
				class="fp-system-banner mx-auto w-full max-w-xl pt-3"
				role={dbNotice === 'blocked' ? 'status' : 'alert'}
				data-testid="db-update-banner"
			>
				<InfoBanner variant={dbNotice === 'quota' || dbNotice === 'unavailable' ? 'error' : 'info'}>
					<p>
						{#if dbNotice === 'newer'}
							{m.db_update_newer()}
						{:else if dbNotice === 'blocked'}
							{m.db_update_blocked()}
						{:else if dbNotice === 'quota'}
							{m.db_storage_quota()}
						{:else}
							{m.db_storage_unavailable()}
						{/if}
					</p>
					{#if dbNotice === 'newer' || dbNotice === 'unavailable'}
						<div class="mt-3">
							<button
								type="button"
								class="btn-primary text-sm"
								data-testid="db-update-reload"
								onclick={() => location.reload()}
							>
								{m.error_reload()}
							</button>
						</div>
					{:else if dbNotice === 'quota'}
						<div class="mt-3 flex flex-wrap gap-2">
							<button
								type="button"
								class="btn-secondary text-sm"
								data-testid="db-quota-dismiss"
								onclick={() => (dbNotice = null)}
							>
								{m.save_failed_dismiss()}
							</button>
						</div>
					{/if}
				</InfoBanner>
			</div>
		{/if}

		{#if unexpectedError}
			<div
				class="fp-system-banner mx-auto w-full max-w-xl pt-3"
				data-testid="unexpected-error-banner"
			>
				<InfoBanner variant="error" role="alert">
					<p>{m.unexpected_error_banner()}</p>
					<div class="mt-3 flex flex-wrap gap-2">
						<button type="button" class="btn-primary text-sm" onclick={() => location.reload()}>
							{m.error_reload()}
						</button>
						<button
							type="button"
							class="btn-secondary text-sm"
							data-testid="unexpected-error-dismiss"
							onclick={() => (unexpectedError = false)}
						>
							{m.save_failed_dismiss()}
						</button>
					</div>
				</InfoBanner>
			</div>
		{/if}

		<div id="main" tabindex="-1" class="fp-main flex-1 outline-none">
			{@render children()}
			{#if showUpdatePrompt}
				<!-- Room for the floating update prompt, so the end of the page can scroll clear of it. -->
				<div class="h-48 md:h-28" aria-hidden="true" data-testid="update-toast-spacer"></div>
			{/if}
		</div>

		{#if showUpdatePrompt}
			<UpdateToast onupdate={applyUpdate} onlater={() => (updateReady = false)} />
		{/if}
	</div>
</div>

<style>
	.fp-shell-body {
		padding-inline-start: var(--fp-rail-w);
	}
	.fp-app-shell[data-hide-nav] .fp-shell-body {
		padding-inline-start: 0;
	}
	.fp-offline-banner {
		padding-top: calc(0.375rem + var(--fp-safe-top));
		padding-inline-start: var(--fp-gutter-start);
		padding-inline-end: var(--fp-gutter-end);
	}
	@media (min-width: 1024px) and (min-height: 501px) {
		.fp-app-shell:not([data-hide-nav]) .fp-offline-banner {
			/* Desktop header already absorbs top safe area above this banner. */
			padding-top: 0.375rem;
		}
	}
	.fp-system-banner {
		padding-inline-start: var(--fp-gutter-start);
		padding-inline-end: var(--fp-gutter-end);
	}
	.fp-main {
		padding-top: var(--fp-safe-top);
		padding-bottom: calc(var(--fp-bottom-nav-h) + 0.75rem);
	}
	.fp-app-shell[data-offline] .fp-main {
		padding-top: 0;
	}
	@media (min-width: 600px) and (min-height: 501px) {
		.fp-app-shell:not([data-hide-nav]) .fp-main {
			padding-bottom: max(1.5rem, var(--fp-safe-bottom));
		}
	}
	@media (min-width: 1024px) and (min-height: 501px) {
		.fp-app-shell:not([data-hide-nav]) .fp-main {
			padding-top: 0;
		}
	}
	@media (orientation: landscape) and (max-height: 500px) {
		.fp-main {
			padding-bottom: max(0.75rem, var(--fp-safe-bottom));
		}
	}
	.fp-app-shell[data-hide-nav] .fp-main {
		padding-bottom: max(1.5rem, var(--fp-safe-bottom));
	}
</style>
