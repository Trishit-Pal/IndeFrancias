<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '$lib/components/Icon.svelte';
	import type { IconName } from '$lib/components/icons';
	import * as m from '$lib/paraglide/messages';

	export interface NavTab {
		readonly href: '/' | '/review' | '/practice' | '/progress' | '/settings';
		readonly label: () => string;
		readonly icon: IconName;
	}

	let {
		tabs,
		tabActive,
		reviewBadge,
		dueCount
	}: {
		tabs: readonly NavTab[];
		tabActive: (href: string) => boolean;
		reviewBadge: string | null;
		dueCount: number;
	} = $props();
</script>

<!-- Tier 3: Sticky editorial top header (tablets >=768px through wide desktop when height > 500px). -->
<header class="fp-desktop-header" data-testid="desktop-header">
	<div class="fp-desktop-header-inner">
		<a
			href={resolve('/')}
			class="flex shrink-0 items-center gap-3 rounded-lg py-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--fp-ink)]"
		>
			<img src="/icon.svg" alt="" class="h-9 w-9 shrink-0 rounded-[10px]" />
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
							class="fp-top-tab relative flex min-h-11 items-center gap-2 rounded-[10px] px-3 py-2 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)] lg:px-3.5 {active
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
									({m.nav_review_due({ count: String(dueCount) })})
								</span>
							{/if}
						</a>
					</li>
				{/each}
			</ul>
		</nav>
	</div>
</header>

<!-- Tier 1 & 2: Portrait bottom tab bar (<768px) -> 64px vertical left rail in short landscape (h <= 500px). -->
<nav class="fp-mobile-nav" aria-label={m.nav_primary_label()}>
	<ul class="fp-mobile-nav-list">
		{#each tabs as tab (tab.href)}
			{@const active = tabActive(tab.href)}
			<li class="fp-mobile-nav-item">
				<a
					href={resolve(tab.href)}
					class="fp-mobile-nav-link {active
						? 'fp-mobile-nav-link--active text-primary'
						: 'text-muted'}"
					aria-current={active ? 'page' : undefined}
					title={tab.label()}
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
					<span class="fp-mobile-nav-label">{tab.label()}</span>
					{#if tab.href === '/review' && reviewBadge}
						<span class="sr-only">
							({m.nav_review_due({ count: String(dueCount) })})
						</span>
					{/if}
				</a>
			</li>
		{/each}
	</ul>
</nav>

<style>
	.fp-desktop-header {
		display: none;
		position: sticky;
		top: 0;
		z-index: 20;
		border-bottom: 1px solid var(--fp-border);
		background: var(--fp-nav);
		padding-top: var(--fp-safe-top);
	}
	.fp-desktop-header-inner {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1.5rem;
		height: 4rem;
		width: 100%;
		max-width: 896px;
		margin-inline: auto;
		padding-inline-start: var(--fp-gutter-start);
		padding-inline-end: var(--fp-gutter-end);
	}
	@media (min-width: 768px) and (min-height: 501px) {
		.fp-desktop-header {
			display: block;
		}
	}
	@media (min-width: 1024px) and (min-height: 501px) {
		.fp-desktop-header-inner {
			max-width: 1040px;
		}
	}
	@media (min-width: 1280px) and (min-height: 501px) {
		.fp-desktop-header-inner {
			max-width: 1240px;
		}
	}

	.fp-mobile-nav {
		position: fixed;
		inset-inline: 0;
		bottom: 0;
		z-index: 20;
		border-top: 1px solid var(--fp-border);
		background: var(--fp-nav);
		padding-bottom: var(--fp-safe-bottom);
		padding-inline-start: var(--fp-safe-left);
		padding-inline-end: var(--fp-safe-right);
	}
	.fp-mobile-nav-list {
		display: flex;
		max-width: 36rem;
		margin-inline: auto;
	}
	.fp-mobile-nav-item {
		flex: 1;
		min-width: 0;
	}
	.fp-mobile-nav-link {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.125rem;
		min-height: 44px;
		min-width: 44px;
		padding: 0.45rem 0.125rem;
		font-size: 0.6875rem;
		font-weight: 500;
		touch-action: manipulation;
		transition: color 0.15s ease;
	}
	.fp-mobile-nav-link:focus-visible {
		outline: 2px solid var(--fp-ink);
		outline-offset: -2px;
		border-radius: var(--fp-r-sm);
	}
	.fp-mobile-nav-label {
		max-width: 100%;
		line-height: 1.3;
		text-align: center;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	@media (max-width: 359px) {
		.fp-mobile-nav-link {
			font-size: 0.6875rem;
			padding-inline: 0.125rem;
		}
	}

	/* Hide compact bottom/rail nav once the sticky editorial top bar takes over. */
	@media (min-width: 768px) and (min-height: 501px) {
		.fp-mobile-nav {
			display: none;
		}
	}

	/* Tier 2: Short landscape phone (<=500px tall) transforms bottom bar into a 64px icon rail. */
	@media (orientation: landscape) and (max-height: 500px) {
		.fp-mobile-nav {
			top: 0;
			bottom: 0;
			left: 0;
			right: auto;
			width: var(--fp-rail-w);
			overflow-y: auto;
			border-top: 0;
			border-right: 1px solid var(--fp-border);
			padding-inline-start: var(--fp-safe-left);
			padding-inline-end: 0;
			padding-top: max(0.25rem, var(--fp-safe-top));
			padding-bottom: max(0.25rem, var(--fp-safe-bottom));
		}
		.fp-mobile-nav-list {
			flex-direction: column;
			justify-content: space-evenly;
			align-items: center;
			min-height: 100%;
			max-width: none;
		}
		.fp-mobile-nav-item {
			flex: 0 0 auto;
			width: 100%;
			display: flex;
			justify-content: center;
		}
		.fp-mobile-nav-link {
			width: 44px;
			height: 44px;
			padding: 0;
			border-radius: var(--fp-r-md);
		}
		.fp-mobile-nav-link--active {
			background: var(--fp-jaipur-light);
		}
		.fp-mobile-nav-label {
			position: absolute;
			width: 1px;
			height: 1px;
			padding: 0;
			margin: -1px;
			overflow: hidden;
			clip: rect(0, 0, 0, 0);
			white-space: nowrap;
			border: 0;
		}
	}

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
