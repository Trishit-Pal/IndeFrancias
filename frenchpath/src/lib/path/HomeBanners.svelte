<script lang="ts">
	import { resolve } from '$app/paths';
	import GateBanner from '$lib/components/GateBanner.svelte';
	import InfoBanner from '$lib/components/InfoBanner.svelte';
	import * as m from '$lib/paraglide/messages';

	let {
		showBackupNudge,
		iosBrowserTab,
		pendingGateLabel,
		onDismissBackupNudge
	}: {
		showBackupNudge: boolean;
		iosBrowserTab: boolean;
		pendingGateLabel: string | null;
		onDismissBackupNudge: () => void;
	} = $props();
</script>

{#if showBackupNudge}
	<InfoBanner variant="note" class="mt-4" role="note">
		<p data-testid="backup-nudge">{m.home_backup_nudge()}</p>
		{#if iosBrowserTab}
			<p class="mt-1 text-xs text-muted" data-testid="ios-backup-a2hs-hint">
				{m.install_ios_guide()}
			</p>
		{/if}
		<div class="mt-2 flex flex-wrap gap-2">
			<a href="{resolve('/settings')}#backup" class="btn-secondary text-sm">
				{m.home_backup_nudge_cta()}
			</a>
			<button type="button" class="btn-secondary text-sm" onclick={onDismissBackupNudge}>
				{m.home_backup_nudge_dismiss()}
			</button>
		</div>
	</InfoBanner>
{/if}

{#if pendingGateLabel}
	<div class="mt-4">
		<GateBanner reason={m.gate_banner_reason({ label: pendingGateLabel })} />
	</div>
{/if}
