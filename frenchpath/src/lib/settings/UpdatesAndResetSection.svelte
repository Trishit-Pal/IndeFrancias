<script lang="ts">
	import { DatabaseBlockedError, resetDatabase, type Settings } from '$lib/db';
	import { checkForUpdate, type UpdateInfo } from '$lib/platform/updates';
	import { completeBlockedReset, wipeLocalData } from '$lib/pwa/wipeLocalData';
	import AboutSection from '$lib/components/AboutSection.svelte';
	import InstallAppBanner from '$lib/components/InstallAppBanner.svelte';
	import * as m from '$lib/paraglide/messages';

	let {
		settings,
		version,
		onUpdate,
		onMessage
	}: {
		settings: Settings;
		version: string;
		onUpdate: (patch: Partial<Settings>) => Promise<void>;
		onMessage: (text: string) => void;
	} = $props();

	let updateChecking = $state(false);
	let updateResult = $state<UpdateInfo | null>(null);
	let updateStatus = $state('');

	let confirmingReset = $state(false);
	let resetPending = $state(false);
	let resetDone = $state(false);
	let mounted = true;
	$effect(() => () => {
		mounted = false;
	});

	async function runUpdateCheck() {
		updateChecking = true;
		updateResult = null;
		try {
			updateResult = await checkForUpdate(version);
			updateStatus = updateResult ? '' : m.updates_current();
		} catch {
			updateStatus = m.updates_error();
		}
		updateChecking = false;
	}

	async function reset() {
		if (resetPending) return;
		resetPending = true;
		try {
			await resetDatabase();
		} catch (error) {
			if (!(error instanceof DatabaseBlockedError)) {
				resetPending = false;
				throw error;
			}
			onMessage(m.settings_reset_blocked());
			void completeBlockedReset(error.completed, () => {
				if (!mounted) return;
				onMessage('');
				resetPending = false;
				resetDone = true;
			});
			return;
		}
		await wipeLocalData();
		location.reload();
	}
</script>

<div id="about" class="fp-anchor-section space-y-6">
	<InstallAppBanner compact />

	<section class="surface-card p-5" data-testid="updates-section">
		<h2 class="fp-serif text-lg font-semibold text-balance text-foreground">
			{m.updates_title()}
		</h2>
		<label class="mt-3 flex min-h-11 cursor-pointer items-center justify-between gap-3">
			<span class="text-sm text-foreground">{m.updates_toggle_label()}</span>
			<input
				type="checkbox"
				class="h-5 w-5 accent-primary"
				checked={settings.updateCheckEnabled}
				onchange={(e) => onUpdate({ updateCheckEnabled: e.currentTarget.checked })}
				data-testid="update-check-toggle"
			/>
		</label>
		<p class="mt-2 text-xs text-muted">{m.updates_privacy_note()}</p>
		{#if settings.updateCheckEnabled}
			<button
				type="button"
				class="btn-secondary mt-3 text-sm"
				onclick={runUpdateCheck}
				disabled={updateChecking}
				aria-busy={updateChecking}
				data-testid="update-check-now"
			>
				{m.updates_check_now()}
			</button>
			{#if updateResult}
				<p
					class="mt-2 text-sm text-foreground"
					role="status"
					aria-live="polite"
					data-testid="updates-status"
				>
					<!-- eslint-disable svelte/no-navigation-without-resolve -- external download URL, not an app route -->
					<a
						href={updateResult.downloadUrl}
						target="_blank"
						rel="noopener noreferrer"
						class="underline"
					>
						{m.updates_available({ version: updateResult.version })}
					</a>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				</p>
			{:else if updateStatus}
				<p
					class="mt-2 text-sm text-muted"
					role="status"
					aria-live="polite"
					data-testid="updates-status"
				>
					{updateStatus}
				</p>
			{/if}
		{/if}
	</section>

	<AboutSection {version} />

	<section class="fp-danger-zone">
		<h2 class="fp-danger-title font-semibold text-balance">
			{m.settings_danger_zone()}
		</h2>
		{#if resetDone}
			<p class="fp-danger-text mt-2 text-sm" role="status" data-testid="reset-complete">
				{m.settings_reset_complete()}
			</p>
			<button
				type="button"
				class="btn-primary mt-2 text-sm"
				onclick={() => location.reload()}
				data-testid="reset-reload"
			>
				{m.settings_reset_reload()}
			</button>
		{:else if confirmingReset}
			<p class="fp-danger-text mt-2 text-sm">
				{m.settings_reset_confirm_desc()}
			</p>
			<div class="mt-2 flex flex-wrap gap-2">
				<button
					type="button"
					class="fp-danger-btn min-h-11 rounded-[12px] px-3 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
					onclick={reset}
					disabled={resetPending}
					aria-busy={resetPending}
					data-testid="reset-confirm"
				>
					{m.settings_reset_yes()}
				</button>
				<button
					type="button"
					class="btn-secondary text-sm"
					onclick={() => (confirmingReset = false)}
				>
					{m.common_cancel()}
				</button>
			</div>
		{:else}
			<button
				type="button"
				class="fp-danger-btn-outline mt-2 min-h-11 rounded-[12px] px-3 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
				onclick={() => (confirmingReset = true)}
				data-testid="reset-progress"
			>
				{m.settings_reset_progress()}
			</button>
		{/if}
	</section>
</div>

<style>
	.fp-danger-zone {
		border: 1px solid color-mix(in srgb, var(--fp-error) 40%, transparent);
		background: color-mix(in srgb, var(--fp-error) 8%, var(--fp-paper));
		border-radius: var(--fp-r-xl);
		padding: 1rem;
	}
	.fp-danger-title {
		color: color-mix(in srgb, var(--fp-error) 75%, var(--fp-ink));
	}
	.fp-danger-text {
		color: color-mix(in srgb, var(--fp-error) 65%, var(--fp-ink));
	}
	.fp-danger-btn {
		background: var(--fp-error);
		color: var(--fp-on-error);
		outline-color: var(--fp-ink);
		touch-action: manipulation;
	}
	.fp-danger-btn-outline {
		border: 1px solid color-mix(in srgb, var(--fp-error) 45%, transparent);
		color: color-mix(in srgb, var(--fp-error) 80%, var(--fp-ink));
		outline-color: var(--fp-ink);
		touch-action: manipulation;
	}
	@media (hover: hover) and (pointer: fine) {
		.fp-danger-btn:hover {
			background: color-mix(in srgb, var(--fp-error) 85%, #000);
		}
		.fp-danger-btn-outline:hover {
			border-color: var(--fp-error);
		}
	}
</style>
