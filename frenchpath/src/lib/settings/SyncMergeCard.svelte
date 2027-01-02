<script lang="ts">
	import { hasDataToLose } from '$lib/pwa/backup';
	import {
		exportSyncFile,
		previewSyncMerge,
		importSyncMerge,
		MAX_SYNC_BYTES
	} from '$lib/sync/mergeFile';
	import { MIN_SYNC_PASSPHRASE_LENGTH } from '$lib/sync/crypto';
	import { dataFileMessage } from '$lib/pwa/dataFileMessage';
	import type { MergeSummary } from '$lib/pwa/merge';
	import { isNativePlatform } from '$lib/platform';
	import { exportBackupNative, shareOrDownloadWebFile } from '$lib/platform/backup';
	import { todayKey } from '$lib/utils/date';
	import Modal from '$lib/components/Modal.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import * as m from '$lib/paraglide/messages';

	let {
		onExportSafetyCopy,
		onMessage
	}: {
		onExportSafetyCopy: () => Promise<boolean>;
		onMessage: (text: string) => void;
	} = $props();

	let syncPassphrase = $state('');
	let showPassphrase = $state(false);
	let syncPreview = $state<MergeSummary | null>(null);
	let pendingSyncJson = $state('');
	let syncExporting = $state(false);
	let syncImporting = $state(false);
	let syncSafetyCopyFailed = $state(false);
	let syncDone = $state(false);

	async function syncExport() {
		if (syncExporting) return;
		if (syncPassphrase.length < MIN_SYNC_PASSPHRASE_LENGTH) {
			onMessage(m.sync_passphrase_hint({ min: MIN_SYNC_PASSPHRASE_LENGTH }));
			return;
		}
		syncExporting = true;
		try {
			const json = await exportSyncFile(syncPassphrase);
			const filename = `frenchpath-sync-${todayKey()}.fpsync`;
			if (isNativePlatform()) {
				await exportBackupNative(json, filename);
			} else {
				const outcome = await shareOrDownloadWebFile(json, filename);
				if (outcome === 'cancelled') return;
			}
			onMessage(m.sync_success());
		} catch (error) {
			onMessage(dataFileMessage(error, m.settings_backup_export_failed()));
		} finally {
			syncExporting = false;
		}
	}

	async function onSyncFile(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		syncDone = false;
		if (file.size > MAX_SYNC_BYTES) {
			onMessage(m.settings_file_too_large({ mb: Math.round(MAX_SYNC_BYTES / 1024 / 1024) }));
			return;
		}
		if (syncPassphrase.length < MIN_SYNC_PASSPHRASE_LENGTH) {
			onMessage(m.sync_passphrase_hint({ min: MIN_SYNC_PASSPHRASE_LENGTH }));
			return;
		}
		try {
			const json = await file.text();
			syncPreview = await previewSyncMerge(json, syncPassphrase);
			pendingSyncJson = json;
		} catch (error) {
			onMessage(dataFileMessage(error, m.settings_import_failed()));
		}
	}

	async function confirmSyncImport(skipSafetyCopy = false) {
		if (!pendingSyncJson || syncImporting) return;
		const json = pendingSyncJson;
		const passphrase = syncPassphrase;
		syncImporting = true;
		syncSafetyCopyFailed = false;
		try {
			if (!skipSafetyCopy && (await hasDataToLose()) && !(await onExportSafetyCopy())) {
				syncSafetyCopyFailed = true;
				return;
			}
			await importSyncMerge(json, passphrase);
			syncDone = true;
		} catch (error) {
			onMessage(dataFileMessage(error, m.settings_import_failed()));
		} finally {
			syncImporting = false;
			if (!syncSafetyCopyFailed) cancelSyncImport();
		}
	}

	function cancelSyncImport() {
		syncPreview = null;
		pendingSyncJson = '';
		syncSafetyCopyFailed = false;
	}
</script>

<div class="border-t border-border pt-5" data-testid="sync-section">
	<h3 class="font-semibold text-balance text-foreground">{m.sync_title()}</h3>
	<p class="mt-1 text-sm text-muted">{m.sync_body()}</p>

	<label class="mt-3 block text-sm text-muted" for="sync-passphrase">
		{m.sync_passphrase_label()}
	</label>
	<div class="mt-1 flex items-center gap-2">
		<input
			id="sync-passphrase"
			name="sync-passphrase"
			type={showPassphrase ? 'text' : 'password'}
			autocomplete="off"
			spellcheck={false}
			aria-describedby="sync-passphrase-hint"
			class="field-input min-w-0 flex-1"
			bind:value={syncPassphrase}
			data-testid="sync-passphrase"
		/>
		<button
			type="button"
			class="btn-secondary shrink-0 px-3"
			data-testid="sync-passphrase-toggle"
			aria-pressed={showPassphrase}
			aria-label={showPassphrase ? m.settings_passphrase_hide() : m.settings_passphrase_show()}
			onclick={() => (showPassphrase = !showPassphrase)}
		>
			<Icon name={showPassphrase ? 'eye-off' : 'eye'} size={18} />
		</button>
	</div>
	<p id="sync-passphrase-hint" class="mt-1 text-xs text-muted">
		{m.sync_passphrase_hint({ min: MIN_SYNC_PASSPHRASE_LENGTH })}
	</p>

	<div class="mt-3 flex flex-wrap gap-2">
		<button
			type="button"
			class="btn-primary text-sm"
			disabled={syncExporting}
			aria-busy={syncExporting}
			onclick={syncExport}
			data-testid="sync-export"
		>
			{m.sync_export()}
		</button>
		<label class="btn-secondary fp-focus-within cursor-pointer text-sm">
			{m.sync_import()}
			<input
				type="file"
				accept="application/json,.fpsync"
				class="sr-only"
				onchange={onSyncFile}
				data-testid="sync-import"
			/>
		</label>
	</div>
	{#if syncDone}
		<p class="mt-3 text-sm text-foreground" role="status" data-testid="sync-complete">
			{m.sync_complete()}
		</p>
		<button
			type="button"
			class="btn-primary mt-2 text-sm"
			onclick={() => location.reload()}
			data-testid="sync-reload"
		>
			{m.settings_reset_reload()}
		</button>
	{/if}
</div>

<Modal
	open={!!syncPreview}
	labelledby="sync-preview-title"
	testid="sync-preview"
	onClose={() => {
		if (!syncImporting) cancelSyncImport();
	}}
>
	{#if syncPreview}
		<h2 id="sync-preview-title" class="font-semibold text-balance text-foreground">
			{m.sync_preview_title()}
		</h2>
		<p class="mt-2 text-sm text-muted">
			{m.sync_preview_body({
				reviews: syncPreview.newReviews,
				lessons: syncPreview.newProgress,
				cards: syncPreview.newCards,
				assessments: syncPreview.newAssessments
			})}
		</p>
		{#if syncPreview.newPractice > 0 || syncPreview.newMistakes > 0}
			<p class="mt-1 text-sm text-muted" data-testid="sync-preview-practice">
				{m.sync_preview_practice({
					practice: syncPreview.newPractice,
					mistakes: syncPreview.newMistakes
				})}
			</p>
		{/if}
		{#if syncPreview.replaced > 0}
			<p class="mt-1 text-sm text-muted" data-testid="sync-preview-replaced">
				{syncPreview.replaced === 1
					? m.sync_preview_replaced_one()
					: m.sync_preview_replaced_other({ count: syncPreview.replaced })}
			</p>
		{/if}
		<p class="mt-1 text-sm text-muted" data-testid="sync-preview-safety-copy">
			{m.settings_import_preview_safety_copy()}
		</p>
		{#if syncSafetyCopyFailed}
			<p class="mt-2 text-sm text-foreground" role="alert" data-testid="sync-safety-copy-failed">
				{m.sync_safety_copy_failed()}
			</p>
		{/if}
		<div class="mt-4 flex flex-wrap gap-2">
			<button
				type="button"
				class="btn-primary text-sm"
				onclick={() => confirmSyncImport()}
				disabled={syncImporting}
				aria-busy={syncImporting}
				data-testid="sync-confirm"
			>
				{syncImporting
					? m.settings_importing()
					: syncSafetyCopyFailed
						? m.common_retry()
						: m.sync_confirm()}
			</button>
			{#if syncSafetyCopyFailed}
				<button
					type="button"
					class="btn-secondary text-sm"
					onclick={() => confirmSyncImport(true)}
					disabled={syncImporting}
					data-testid="sync-confirm-anyway"
				>
					{m.sync_merge_anyway()}
				</button>
			{/if}
			<button
				type="button"
				class="btn-secondary text-sm"
				onclick={cancelSyncImport}
				disabled={syncImporting}
				data-testid="sync-cancel"
			>
				{m.common_cancel()}
			</button>
		</div>
	{/if}
</Modal>
