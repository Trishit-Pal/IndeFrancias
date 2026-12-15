<script lang="ts">
	import { onMount } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { afterNavigate, onNavigate } from '$app/navigation';
	import { pwaInfo } from 'virtual:pwa-info';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import Icon from '$lib/components/Icon.svelte';
	import InfoBanner from '$lib/components/InfoBanner.svelte';
	import UpdateToast from '$lib/components/UpdateToast.svelte';
	import { isSessionRoute } from '$lib/pwa/updatePrompt';
	import { shellChrome, refreshDueCount } from '$lib/shell/chrome.svelte';
	import { formatNavBadgeCount } from '$lib/shell/dueBadge';
	import type { IconName } from '$lib/components/icons';
	import { LANGUAGES } from '$lib/i18n/languages';
	import * as m from '$lib/paraglide/messages';
	import { getLocale } from '$lib/paraglide/runtime';
	import { network } from '$lib/stores/online.svelte';
	import {
		settingsRepo,
		onDatabaseNotice,
		DatabaseNewerError,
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
	import { applyTheme, isDarkTheme, watchSystemTheme } from '$lib/theme/apply';
	import { configureTts } from '$lib/audio/tts';
	import { isNativePlatform, isDesktopPlatform } from '$lib/platform';
	import { initNativeShell, syncNativeStatusBar } from '$lib/platform/shell';
	import { showRevisionNotification } from '$lib/platform/notifications';
	// Self-hosted fonts — served from origin to satisfy the strict
	// `default-src 'self'` CSP and keep the app fully offline-capable.
	// (Loading them from Google's CDN is blocked by CSP and breaks offline.)
	import '@fontsource-variable/newsreader/standard.css';
	import '@fontsource-variable/newsreader/standard-italic.css';
	import '@fontsource-variable/plus-jakarta-sans/wght.css';
	import '@fontsource/dm-mono/400.css';
	import '@fontsource/dm-mono/500.css';
	import '@fontsource/tiro-devanagari-hindi/400.css';
	import '@fontsource/tiro-devanagari-hindi/400-italic.css';
	import './layout.css';
	import favicon from '$lib/assets/favicon.svg';

	let { children } = $props();

	const webManifestLink = pwaInfo ? pwaInfo.webManifest.linkTag : '';

	// `as const` keeps each href a string-literal type so resolve() below
	// (which requires a known route literal) stays type-safe.
	const tabs = [
		{ href: '/', label: m.nav_learn, icon: 'learn' as IconName },
		{ href: '/review', label: m.nav_review, icon: 'review' as IconName },
		{ href: '/progress', label: m.nav_progress, icon: 'progress' as IconName },
		{ href: '/settings', label: m.nav_settings, icon: 'settings' as IconName }
	] as const;
	const path = $derived(page.url.pathname);
	// Lesson and review keep an in-screen Home control. Checkpoint and exam keep the tabs.
	// Onboarding sets shellChrome.hideNav from the home page.
	const hideNav = $derived(
		shellChrome.hideNav ||
			(page.route.id?.startsWith('/learn/') ?? false) ||
			page.route.id === '/review'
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
	const showUpdatePrompt = $derived(updateReady && !isSessionRoute(page.route.id));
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

		void (async () => {
			if (isNativePlatform()) void initNativeShell();
			// Neither the Capacitor native shell nor the Tauri desktop shell benefit
			// from the PWA service worker — both already serve the bundle locally
			// (WebView bundle / WebView2 local files ARE the offline cache), and the
			// SW's navigateFallback fights local serving. (mobile-architecture.md R3)
			if (!isNativePlatform() && !isDesktopPlatform()) {
				const { registerSW } = await import('virtual:pwa-register');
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
			}

			const settings = await settingsRepo.getSettings();
			document.documentElement.classList.toggle('reduce-motion', settings.reduceMotion);
			// The language actually rendered, not the saved setting: on a first visit Paraglide
			// renders the browser's preferred language while the saved setting is still `en`.
			document.documentElement.lang = LANGUAGES[getLocale()].htmlLang;
			configureTts(settings.ttsVoice, settings.audioSpeed);
			await syncTheme(settings);
			void refreshDueCount();
			cleanup = watchSystemTheme(() => void syncTheme());
		})();

		const onVisibility = () => void maybeNotifyRevision();
		document.addEventListener('visibilitychange', onVisibility);
		// A DatabaseNewerError already has its own, more useful banner.
		const onUnhandledRejection = (event: PromiseRejectionEvent) => {
			if (event.reason instanceof DatabaseNewerError) return;
			unexpectedError = true;
		};
		window.addEventListener('unhandledrejection', onUnhandledRejection);
		const offDatabaseNotice = onDatabaseNotice((kind) => {
			// 'ready' only ends the wait it announced; a 'newer' banner still needs its reload.
			if (kind !== 'ready') dbNotice = kind;
			else if (dbNotice === 'blocked') dbNotice = null;
		});

		return () => {
			cleanup?.();
			offDatabaseNotice();
			window.removeEventListener('unhandledrejection', onUnhandledRejection);
			document.removeEventListener('visibilitychange', onVisibility);
		};
	});

	function tabActive(href: string): boolean {
		if (href === '/') {
			return path === '/' || path.startsWith('/checkpoint/') || path.startsWith('/exam/');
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
	<meta property="og:title" content="FrenchPath — Learn French" />
	<meta
		property="og:description"
		content="Offline-first French PWA with Hindi/English bridges. Your progress stays on your device."
	/>
	<meta property="og:type" content="website" />
	<meta name="theme-color" content="#f7f3ec" />
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- trusted build-time string -->
	{@html webManifestLink}
</svelte:head>

<div class="flex min-h-dvh flex-col bg-background text-foreground">
	<a
		href="#main"
		class="btn-secondary sr-only bg-card focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
	>
		{m.skip_to_content()}
	</a>
	<div role="status" aria-live="polite" class="sr-only">{routeAnnouncement}</div>

	<!-- Desktop editorial top bar (lg+). Hidden during a lesson, a review, and onboarding. -->
	{#if !hideNav}
		<header
			class="sticky top-0 z-20 hidden border-b border-border bg-nav lg:block"
			data-testid="desktop-header"
		>
			<div class="mx-auto flex h-16 max-w-[1040px] items-center justify-between gap-6 px-8">
				<a
					href={resolve('/')}
					class="flex items-center gap-3 rounded-lg py-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--fp-ink)]"
				>
					<img src="/icon.svg" alt="" class="h-9 w-9 rounded-[10px]" />
					<div class="flex items-baseline gap-2.5">
						<span class="fp-wordmark text-foreground">FrenchPath</span>
						<span class="hidden text-xs text-muted xl:inline">{m.home_subtitle()}</span>
					</div>
				</a>

				<nav aria-label={m.nav_primary_label()}>
					<ul class="flex items-center gap-1">
						{#each tabs as tab (tab.href)}
							{@const active = tabActive(tab.href)}
							<li>
								<a
									href={resolve(tab.href)}
									class="fp-top-tab relative flex min-h-11 items-center gap-2 rounded-[10px] px-3.5 py-2 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)] {active
										? 'fp-top-tab--active bg-jaipur-light text-primary'
										: 'text-muted hover:bg-subtle hover:text-foreground'}"
									aria-current={active ? 'page' : undefined}
								>
									<Icon name={tab.icon} size={17} />
									<span>{tab.label()}</span>
									{#if tab.href === '/review' && reviewBadge}
										<span
											class="fp-nav-badge fp-figure"
											data-testid="nav-review-badge"
											aria-hidden="true"
										>
											{reviewBadge}
										</span>
										<span class="sr-only">
											({m.nav_review_due({ count: String(shellChrome.dueCount) })})
										</span>
									{/if}
								</a>
							</li>
						{/each}
					</ul>
				</nav>
			</div>
		</header>
	{/if}

	<div class="flex flex-1 flex-col">
		{#if !network.online}
			<div
				class="border-b border-saffron/40 bg-saffron/15 px-4 py-1.5 text-center text-xs font-medium text-saffron-text"
				style="padding-top: calc(0.375rem + env(safe-area-inset-top))"
				role="status"
				data-testid="offline-banner"
			>
				{m.offline_banner()}
			</div>
		{/if}

		{#if dbNotice}
			<div
				class="mx-auto w-full max-w-xl px-4 pt-3"
				role={dbNotice === 'newer' ? 'alert' : 'status'}
				data-testid="db-update-banner"
			>
				<InfoBanner variant="info">
					<p>{dbNotice === 'newer' ? m.db_update_newer() : m.db_update_blocked()}</p>
					{#if dbNotice === 'newer'}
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
					{/if}
				</InfoBanner>
			</div>
		{/if}

		{#if unexpectedError}
			<div class="mx-auto w-full max-w-xl px-4 pt-3">
				<InfoBanner variant="error" role="alert">
					<p>{m.unexpected_error_banner()}</p>
					<div class="mt-3 flex flex-wrap gap-2">
						<button type="button" class="btn-primary text-sm" onclick={() => location.reload()}>
							{m.error_reload()}
						</button>
						<button
							type="button"
							class="btn-secondary text-sm"
							onclick={() => (unexpectedError = false)}
						>
							{m.save_failed_dismiss()}
						</button>
					</div>
				</InfoBanner>
			</div>
		{/if}

		<div
			id="main"
			tabindex="-1"
			class="flex-1 outline-none {hideNav
				? 'pb-6'
				: 'pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-6'}"
			style="padding-top: env(safe-area-inset-top)"
		>
			{@render children()}
			{#if showUpdatePrompt}
				<!-- Room for the floating update prompt, so the end of the page can scroll clear of it. -->
				<div class="h-36" aria-hidden="true" data-testid="update-toast-spacer"></div>
			{/if}
		</div>

		{#if showUpdatePrompt}
			<UpdateToast onupdate={applyUpdate} onlater={() => (updateReady = false)} />
		{/if}

		<!-- Mobile bottom nav (< lg). Shares hideNav with the desktop editorial header. -->
		{#if !hideNav}
			<nav
				class="fp-mobile-nav fixed inset-x-0 bottom-0 z-10 border-t border-border bg-nav pb-[env(safe-area-inset-bottom)] lg:hidden"
				aria-label={m.nav_primary_label()}
			>
				<ul class="mx-auto flex max-w-xl">
					{#each tabs as tab (tab.href)}
						{@const active = tabActive(tab.href)}
						<li class="flex-1">
							<a
								href={resolve(tab.href)}
								class="flex min-h-11 flex-col items-center justify-center gap-0.5 py-2 text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)] {active
									? 'text-primary'
									: 'text-muted'}"
								aria-current={active ? 'page' : undefined}
							>
								<span class="relative inline-flex">
									<Icon name={tab.icon} size={21} />
									{#if tab.href === '/review' && reviewBadge}
										<span
											class="fp-nav-badge fp-nav-badge--mobile fp-figure"
											data-testid="nav-review-badge-mobile"
											aria-hidden="true"
										>
											{reviewBadge}
										</span>
									{/if}
								</span>
								<span>{tab.label()}</span>
								{#if tab.href === '/review' && reviewBadge}
									<span class="sr-only">
										({m.nav_review_due({ count: String(shellChrome.dueCount) })})
									</span>
								{/if}
							</a>
						</li>
					{/each}
				</ul>
			</nav>
		{/if}
	</div>
</div>

<style>
	.fp-wordmark {
		font-family: var(--fp-font-display);
		font-weight: 550;
		font-size: 1.2rem;
		letter-spacing: -0.015em;
		line-height: 1.1;
	}
	.fp-top-tab {
		touch-action: manipulation;
	}
	.fp-top-tab--active::after {
		content: '';
		position: absolute;
		left: 0.875rem;
		right: 0.875rem;
		bottom: 4px;
		height: 2px;
		border-radius: 999px;
		background: var(--fp-primary);
	}
	.fp-nav-badge {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 1.35rem;
		height: 1.25rem;
		padding: 0 0.35rem;
		border-radius: var(--fp-r-pill);
		background: var(--fp-primary);
		color: var(--fp-primary-foreground);
		font-size: 0.7rem;
		font-weight: 700;
		line-height: 1;
	}
	.fp-nav-badge--mobile {
		position: absolute;
		top: -0.35rem;
		right: -0.65rem;
		min-width: 1.15rem;
		height: 1.05rem;
		padding: 0 0.25rem;
		font-size: 0.65rem;
	}
</style>
