<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Settings } from '$lib/db';
	import BackupRestoreCard from './BackupRestoreCard.svelte';
	import SyncMergeCard from './SyncMergeCard.svelte';
	import * as m from '$lib/paraglide/messages';

	let {
		settings,
		persisted,
		localeTag,
		onSettingsChanged,
		onPersistedChanged,
		onMessage
	}: {
		settings: Settings;
		persisted: boolean;
		localeTag: string;
		onSettingsChanged: (next: Settings) => void;
		onPersistedChanged: (next: boolean) => void;
		onMessage: (text: string) => void;
	} = $props();

	let backupCard = $state<BackupRestoreCard | null>(null);
</script>

<section id="data" class="surface-card fp-anchor-section space-y-6 p-5">
	<div data-testid="sovereignty-panel">
		<h2 class="fp-serif text-lg font-semibold text-balance text-foreground">
			{m.settings_section_data_privacy()}
		</h2>
		<p class="mt-1 text-sm text-muted">{m.settings_sovereignty_desc()}</p>
		<ul class="mt-2.5 list-inside list-disc space-y-1 text-sm text-muted">
			<li>{m.settings_sovereignty_item_ondevice()}</li>
			<li>{m.settings_sovereignty_item_export()}</li>
			<li>{m.settings_sovereignty_item_sync()}</li>
		</ul>
		<p class="mt-2 text-xs text-muted">
			<a
				href={resolve('/privacy')}
				class="inline-flex min-h-11 items-center text-primary underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]"
			>
				{m.settings_sovereignty_doc()}
			</a>
		</p>
	</div>

	<BackupRestoreCard
		bind:this={backupCard}
		{settings}
		{persisted}
		{localeTag}
		{onSettingsChanged}
		{onPersistedChanged}
		{onMessage}
	/>

	<SyncMergeCard
		onExportSafetyCopy={() => backupCard?.exportSafetyCopy() ?? Promise.resolve(false)}
		{onMessage}
	/>
</section>
